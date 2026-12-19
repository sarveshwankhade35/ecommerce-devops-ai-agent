CREATE TABLE IF NOT EXISTS products (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  description TEXT,
  price NUMERIC(10,2) NOT NULL,
  image_url VARCHAR(500),
  stock INTEGER NOT NULL DEFAULT 0
);

CREATE UNIQUE INDEX IF NOT EXISTS products_name_unique_idx ON products (name);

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

DELETE FROM products p
WHERE p.name IN ('DevOps Hoodie', 'Cloud Mug', 'Kubernetes Cap')
  AND NOT EXISTS (
    SELECT 1 FROM order_items oi WHERE oi.product_id = p.id
  );

INSERT INTO products (name, description, price, image_url, stock)
VALUES
('Samsung Galaxy S Series', 'Flagship Android smartphone with a vivid AMOLED display and pro-grade camera.', 899.99, 'https://images.unsplash.com/photo-1610945265064-0e34e5519bbf?auto=format&fit=crop&w=900&q=85', 18),
('Apple iPhone Pro', 'Premium smartphone with an advanced camera system and all-day battery life.', 999.00, 'https://images.unsplash.com/photo-1592750475338-74b7b21085ab?auto=format&fit=crop&w=900&q=85', 16),
('Samsung Galaxy Tab', 'Lightweight tablet for streaming, reading, and getting work done on the go.', 549.99, 'https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?auto=format&fit=crop&w=900&q=85', 12),
('Apple iPad Air', 'Versatile tablet with a bright display for creative work and everyday use.', 599.00, 'https://images.unsplash.com/photo-1544244015-0df4b3ffc6b0?auto=format&fit=crop&w=900&q=85', 14),
('Samsung Galaxy Book', 'Thin-and-light laptop with a crisp display for work, study, and travel.', 1099.99, 'https://images.unsplash.com/photo-1496181133206-80ce9b88a853?auto=format&fit=crop&w=900&q=85', 9),
('Apple MacBook Air', 'Portable laptop with a quiet design and performance for everyday tasks.', 1199.00, 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&w=900&q=85', 11),
('Lenovo Yoga Laptop', 'Flexible 2-in-1 laptop for note-taking, presentations, and creative projects.', 849.99, 'https://images.unsplash.com/photo-1588872657578-7efd1f1555ed?auto=format&fit=crop&w=900&q=85', 8)
ON CONFLICT (name) DO UPDATE SET
  description = EXCLUDED.description,
  price = EXCLUDED.price,
  image_url = EXCLUDED.image_url;
