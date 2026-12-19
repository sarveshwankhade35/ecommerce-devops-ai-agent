import React, {useEffect, useState} from 'react';
import {createRoot} from 'react-dom/client';
import './styles.css';

const API = import.meta.env.VITE_API_URL || 'http://localhost:8000/api';

function App(){
 const [products,setProducts]=useState([]); const [cart,setCart]=useState([]); const [cartOpen,setCartOpen]=useState(false);
 const [order,setOrder]=useState(null); const [status,setStatus]=useState('');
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
 const place=async()=>{if(!cart.length)return;try{const r=await fetch(`${API}/orders`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({customer_name:'Guest Customer',customer_email:'guest@example.com',items:cart.map(x=>({product_id:x.id,quantity:x.quantity}))})});const data=await r.json();if(r.ok){setOrder(data);setCart([])}else setStatus(data.detail||'Order failed')}catch(error){setStatus(`Order could not be placed: ${error.message}`)}};
 return <div><header><button className="brand" onClick={()=>setOrder(null)}>DEV<span>SHOP</span></button><button className="cart-button" onClick={()=>setCartOpen(true)}>Cart <b>{cart.reduce((n,x)=>n+x.quantity,0)}</b></button></header>
 <main>{order?<section className="confirmation"><p>ORDER CONFIRMED</p><h1>#{order.order_id}</h1><h2>${order.total}</h2><button onClick={()=>setOrder(null)}>Continue shopping</button></section>:<><section className="hero"><p>ENGINEERED GOODS</p><h1>Tools for the<br/>ones who ship.</h1></section><section className="grid">{products.map(p=><article key={p.id}><div className="product-art"><span>{p.name.split(' ')[0]}</span></div><div className="product-info"><h2>{p.name}</h2><p>{p.description}</p><strong>${Number(p.price).toFixed(2)}</strong><button onClick={()=>add(p)}>Add to cart</button></div></article>)}</section></>}{status&&<p className="status">{status}</p>}</main>
 {cartOpen&&<aside className="drawer"><button className="close" onClick={()=>setCartOpen(false)}>×</button><h2>Your cart</h2>{cart.map(x=><div className="cart-row" key={x.id}><div><h3>{x.name}</h3><p>{x.quantity} × ${Number(x.price).toFixed(2)}</p></div><button onClick={()=>remove(x.id)}>Remove</button></div>)}<div className="total"><span>Total</span><strong>${total.toFixed(2)}</strong></div><button className="checkout" disabled={!cart.length} onClick={place}>Place order</button></aside>}</div>
}
createRoot(document.getElementById('root')).render(<App/>);
