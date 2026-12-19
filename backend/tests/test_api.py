from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_openapi_available():
    response = client.get("/openapi.json")
    assert response.status_code == 200


def test_prometheus_metrics_endpoint():
    response = client.get("/metrics")
    assert response.status_code == 200
    assert "text/plain" in response.headers["content-type"]
    assert b"ecommerce_http_requests_total" in response.content


def test_cart_lifecycle():
    cart_id = "test-cart"
    response = client.put(f"/api/cart/{cart_id}", json={"product_id": 1, "quantity": 2})
    assert response.status_code == 200
    assert response.json()["items"] == [{"product_id": 1, "quantity": 2}]

    response = client.delete(f"/api/cart/{cart_id}/1")
    assert response.status_code == 200
    assert response.json()["items"] == []
