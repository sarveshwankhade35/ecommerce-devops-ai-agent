CREATE TABLE IF NOT EXISTS products (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  description TEXT,
  price NUMERIC(10,2) NOT NULL,
  image_url VARCHAR(500),
  stock INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS orders (
  id SERIAL PRIMARY KEY,
  customer_name VARCHAR(100) NOT NULL,
  customer_email VARCHAR(200) NOT NULL,
  total NUMERIC(10,2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_items (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(10,2) NOT NULL
);

INSERT INTO products (name, description, price, image_url, stock)
VALUES
('DevOps Hoodie', 'Comfortable hoodie for late-night deployments', 39.99, '/images/hoodie.svg', 25),
('Cloud Mug', 'Ceramic mug for cloud architecture planning', 14.99, '/images/mug.svg', 50),
('Kubernetes Cap', 'Adjustable cap for cluster operators', 19.99, '/images/cap.svg', 30)
ON CONFLICT DO NOTHING;
