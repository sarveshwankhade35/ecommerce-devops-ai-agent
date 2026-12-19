import React, {useEffect, useState} from 'react';
import {createRoot} from 'react-dom/client';
import './market.css';

const API = import.meta.env.VITE_API_URL || 'http://localhost:8000/api';

function App(){
 const [products,setProducts]=useState([]); const [cart,setCart]=useState([]); const [cartOpen,setCartOpen]=useState(false);
 const [order,setOrder]=useState(null); const [status,setStatus]=useState('');
 const [category,setCategory]=useState('Everything'); const [query,setQuery]=useState('');
 useEffect(()=>{
  let cancelled=false;
  const loadProducts=async()=>{
   try{
   const response=await fetch(`${API}/products`);
      const data=await response.json();
      if(!response.ok)throw new Error(data.detail||`Request failed (${response.status})`);
      if(!Array.isArray(data))throw new Error('The products API returned an invalid response.');
      if(!cancelled){setProducts(data);setStatus(data.length?'':'No products are available yet.');}
   }catch(error){
	if(!cancelled){setProducts([]);setStatus(`Products could not be loaded: ${error.message}`);}
   }
  };
  loadProducts();
  return()=>{cancelled=true;};
 },[]);
 const add=(product)=>setCart(prev=>{const found=prev.find(x=>x.id===product.id);return found?prev.map(x=>x.id===product.id?{...x,quantity:x.quantity+1}:x):[...prev,{...product,quantity:1}]});
 const remove=(id)=>setCart(prev=>prev.filter(x=>x.id!==id));
 const total=cart.reduce((sum,x)=>sum+Number(x.price)*x.quantity,0);
 const categoryOf=(product)=>{const name=product.name.toLowerCase();if(name.includes('phone')||name.includes('galaxy s')||name.includes('iphone'))return 'Phones';if(name.includes('book')||name.includes('macbook')||name.includes('laptop'))return 'Laptops';if(name.includes('tab')||name.includes('ipad'))return 'Tablets';return 'Everything'};
 const filteredProducts=products.filter(product=>(category==='Everything'||categoryOf(product)===category)&&`${product.name} ${product.description}`.toLowerCase().includes(query.toLowerCase()));
 const place=async()=>{if(!cart.length)return;try{const r=await fetch(`${API}/orders`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({customer_name:'Guest Customer',customer_email:'guest@example.com',items:cart.map(x=>({product_id:x.id,quantity:x.quantity}))})});const data=await r.json();if(r.ok){setOrder(data);setCart([])}else setStatus(data.detail||'Order failed')}catch(error){setStatus(`Order could not be placed: ${error.message}`)}};
 return <div className="store"><div className="announcement">Free delivery on orders over $100 <span>Thoughtful tech. Better everyday.</span></div>
 <header className="site-header"><a className="brand" href="#top" onClick={()=>setOrder(null)}><span className="brand-mark">O</span>orbit<span className="brand-dot">.</span></a><nav className="main-nav"><a href="#products">Shop</a><a href="#products" onClick={()=>setCategory('Phones')}>Phones</a><a href="#products" onClick={()=>setCategory('Laptops')}>Laptops</a><a href="#products" onClick={()=>setCategory('Tablets')}>Tablets</a></nav><div className="header-tools"><label className="search-box"><span>Search</span><input aria-label="Search devices" placeholder="Phones, laptops, tablets" value={query} onChange={event=>setQuery(event.target.value)}/></label><button className="cart-button" onClick={()=>setCartOpen(true)} aria-label={`Open bag, ${cart.reduce((n,x)=>n+x.quantity,0)} items`}><span>Bag</span><b>{cart.reduce((n,x)=>n+x.quantity,0)}</b></button></div></header>
 <main id="top">{order?<section className="confirmation"><span className="success-mark">✓</span><p className="eyebrow">ORDER PLACED</p><h1>Thanks for choosing better.</h1><p>Order <strong>#{order.order_id}</strong> is confirmed.</p><h2>${Number(order.total).toFixed(2)}</h2><button onClick={()=>setOrder(null)}>Continue shopping</button></section>:<><section className="hero"><div className="hero-copy"><p className="eyebrow">THE EVERYDAY TECH EDIT</p><h1>Good tech.<br/><em>Good choice.</em></h1><p>Find the devices that make work flow, ideas grow, and downtime feel like yours.</p><a className="hero-link" href="#products">Explore the collection <span>↘</span></a><div className="hero-note"><span>01</span><i></i><span>Made for your day</span></div></div><div className="hero-art"><img src="https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=1400&q=88" alt="Modern smartphone"/><span className="art-label">DAILY<br/>DRIVER</span><span className="art-caption">Good things, close at hand.</span></div></section><section className="collection" id="products"><div className="section-heading"><div><p className="eyebrow">CURATED FOR YOU</p><h2>Find your next favorite.</h2></div><span>{filteredProducts.length} devices</span></div><div className="category-tabs">{['Everything','Phones','Laptops','Tablets'].map(item=><button key={item} className={category===item?'active':''} onClick={()=>setCategory(item)}>{item}</button>)}</div>{status&&<p className={products.length?'status':'status status-error'} role="status">{status}</p>}<section className="grid">{filteredProducts.map((p,index)=><article className="product-card" key={p.id}><div className="product-art"><img src={p.image_url} alt={p.name} loading="lazy" onError={event=>{event.currentTarget.style.display='none';}}/><span className="product-index">{String(index+1).padStart(2,'0')}</span><span className="product-category">{categoryOf(p)}</span></div><div className="product-info"><div className="product-title"><h3>{p.name}</h3><strong>${Number(p.price).toFixed(2)}</strong></div><p>{p.description}</p><div className="product-footer"><span>{p.stock>0?`${p.stock} available`:'Out of stock'}</span><button disabled={p.stock<1} onClick={()=>add(p)}>Add to bag <b>+</b></button></div></div></article>)}</section>{!filteredProducts.length&&!status&&<p className="empty-results">No devices match your search. Try another category.</p>}</section><section className="promise-row"><div><span>01</span><strong>Good value</strong><p>Tech worth keeping.</p></div><div><span>02</span><strong>Helpful by design</strong><p>Less noise, better choices.</p></div><div><span>03</span><strong>Easy checkout</strong><p>A few clicks to done.</p></div></section></>}</main>
 {cartOpen&&<aside className="drawer"><button className="close" onClick={()=>setCartOpen(false)}>×</button><h2>Your cart</h2>{cart.map(x=><div className="cart-row" key={x.id}><div><h3>{x.name}</h3><p>{x.quantity} × ${Number(x.price).toFixed(2)}</p></div><button onClick={()=>remove(x.id)}>Remove</button></div>)}<div className="total"><span>Total</span><strong>${total.toFixed(2)}</strong></div><button className="checkout" disabled={!cart.length} onClick={place}>Place order</button></aside>}</div>
}
createRoot(document.getElementById('root')).render(<App/>);
