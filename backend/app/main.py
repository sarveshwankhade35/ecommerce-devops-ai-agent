import os
import time
from typing import Optional
from fastapi import FastAPI, Depends, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from prometheus_client import CONTENT_TYPE_LATEST, Counter, Histogram, generate_latest
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session, sessionmaker
from starlette.responses import Response

DATABASE_URL = os.getenv("DATABASE_URL", "postgresql+psycopg://shop:shop_password@postgres:5432/shop")
engine = create_engine(DATABASE_URL, pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)

app = FastAPI(title="E-Commerce API", version="1.0.0")
app.add_middleware(CORSMiddleware, allow_origins=os.getenv("CORS_ORIGINS", "*").split(","), allow_credentials=True, allow_methods=["*"], allow_headers=["*"])
HTTP_REQUESTS = Counter("ecommerce_http_requests_total", "HTTP requests served by the ecommerce API", ["method", "path", "status"])
HTTP_REQUEST_DURATION = Histogram("ecommerce_http_request_duration_seconds", "HTTP request duration in seconds", ["method", "path"])

@app.middleware("http")
async def collect_http_metrics(request, call_next):
    started = time.perf_counter()
    response = await call_next(request)
    if request.url.path != "/metrics":
        route = request.scope.get("route")
        path = route.path if route else "unmatched"
        HTTP_REQUESTS.labels(request.method, path, str(response.status_code)).inc()
        HTTP_REQUEST_DURATION.labels(request.method, path).observe(time.perf_counter() - started)
    return response

cart: dict[str, dict[int, int]] = {}

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

class CartItem(BaseModel):
    product_id: int = Field(gt=0)
    quantity: int = Field(gt=0, le=20)

class OrderCreate(BaseModel):
    customer_name: str = Field(min_length=2, max_length=100)
    customer_email: str = Field(min_length=3, max_length=200)
    items: list[CartItem]

@app.get("/health")
def health(db: Session = Depends(get_db)):
    db.execute(text("SELECT 1"))
    return {"status": "ok", "database": "connected"}

@app.get("/metrics", include_in_schema=False)
def metrics():
    return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)

@app.get("/api/products")
def products(db: Session = Depends(get_db)):
    rows = db.execute(text("SELECT id, name, description, price, image_url, stock FROM products ORDER BY id"))
    return [dict(row._mapping) for row in rows]

@app.get("/api/products/{product_id}")
def product(product_id: int, db: Session = Depends(get_db)):
    row = db.execute(text("SELECT id, name, description, price, image_url, stock FROM products WHERE id=:id"), {"id": product_id}).mappings().first()
    if not row:
        raise HTTPException(404, "Product not found")
    return dict(row)

@app.get("/api/cart/{cart_id}")
def get_cart(cart_id: str):
    return {"cart_id": cart_id, "items": [{"product_id": pid, "quantity": qty} for pid, qty in cart.get(cart_id, {}).items()]}

@app.put("/api/cart/{cart_id}")
def update_cart(cart_id: str, item: CartItem):
    items = cart.setdefault(cart_id, {})
    if item.quantity:
        items[item.product_id] = item.quantity
    return get_cart(cart_id)

@app.delete("/api/cart/{cart_id}/{product_id}")
def remove_cart_item(cart_id: str, product_id: int):
    cart.setdefault(cart_id, {}).pop(product_id, None)
    return get_cart(cart_id)

@app.post("/api/orders", status_code=201)
def create_order(order: OrderCreate, db: Session = Depends(get_db)):
    if not order.items:
        raise HTTPException(400, "At least one item is required")
    total = 0.0
    for item in order.items:
        row = db.execute(text("SELECT price, stock FROM products WHERE id=:id"), {"id": item.product_id}).mappings().first()
        if not row:
            raise HTTPException(404, f"Product {item.product_id} not found")
        if row["stock"] < item.quantity:
            raise HTTPException(400, f"Insufficient stock for product {item.product_id}")
        total += float(row["price"] * item.quantity)
    result = db.execute(text("INSERT INTO orders (customer_name, customer_email, total) VALUES (:name, :email, :total) RETURNING id"), {"name": order.customer_name, "email": order.customer_email, "total": total})
    order_id = result.scalar_one()
    for item in order.items:
        db.execute(text("INSERT INTO order_items (order_id, product_id, quantity, unit_price) SELECT :order_id, :product_id, :quantity, price FROM products WHERE id=:product_id"), {"order_id": order_id, "product_id": item.product_id, "quantity": item.quantity})
        db.execute(text("UPDATE products SET stock=stock-:quantity WHERE id=:product_id"), {"quantity": item.quantity, "product_id": item.product_id})
    db.commit()
    return {"order_id": order_id, "status": "confirmed", "total": round(total, 2)}
