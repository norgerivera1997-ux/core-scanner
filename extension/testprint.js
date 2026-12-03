document.getElementById('d').textContent = new Date().toLocaleString();
window.addEventListener('load', () => setTimeout(() => window.print(), 400));
