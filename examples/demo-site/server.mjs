// A tiny multi-page site used to try testmyapp offline and in the e2e test.
//   node examples/demo-site/server.mjs        → http://localhost:4173
// Login: demo / demo-pass
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

const USER = 'demo';
const PASS = 'demo-pass';
const PRODUCTS = [
  { id: 1, name: 'Backpack', price: 29 },
  { id: 2, name: 'Bike Light', price: 10 },
  { id: 3, name: 'T-Shirt', price: 16 },
  { id: 4, name: 'Jacket', price: 50 },
];

const layout = (title, body, { nav = true } = {}) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${title}</title></head>
<body>
${nav ? `<nav><a href="/">Home</a> <a href="/products">Products</a> <a href="/profile">Profile</a> <a href="/about">About</a> <a href="/logout">Log out</a></nav>` : ''}
<main>${body}</main>
</body></html>`;

const pages = {
  '/': () => layout('Demo Shop', `<h1>Welcome to Demo Shop</h1><p><a href="/login">Sign in</a> or read <a href="/about">about us</a>.</p>`),
  '/about': () =>
    layout(
      'About us',
      `<h1>About</h1><a href="https://example.com">Partner site</a> <a href="/files/report.pdf">Annual report (PDF)</a>
       <a href="/does-not-exist">Broken link</a> <a href="/products?utm_source=newsletter">Products (tracked)</a>`,
    ),
  '/login': (_req, error) =>
    layout(
      'Sign in',
      `<h1>Sign in</h1>${error ? `<p role="alert">${error}</p>` : ''}
       <form method="post" action="/login">
         <label for="user">Username</label><input id="user" name="user" type="text">
         <label for="pass">Password</label><input id="pass" name="pass" type="password">
         <button type="submit">Sign in</button>
       </form>`,
      { nav: false },
    ),
  '/dashboard': () => layout('Dashboard', `<h1>Dashboard</h1><p>Welcome back.</p><a href="/products">Browse products</a> <a href="/chart">Live chart</a>`),
  '/products': () =>
    layout(
      'Products',
      `<h1>Products</h1>
       <label for="q">Search</label><input id="q" type="search" data-testid="product-search">
       <label for="sort">Sort by</label><select id="sort"><option>Name</option><option>Price</option></select>
       <ul>${PRODUCTS.map((p) => `<li><a href="/products/${p.id}">${p.name}</a> — $${p.price} <button>Add to cart</button></li>`).join('')}</ul>`,
    ),
  '/profile': () =>
    layout(
      'Profile',
      `<h1>Profile</h1>
       <form>
         <label for="name">Full name</label><input id="name" name="name" data-testid="profile-name">
         <label for="email">Email</label><input id="email" type="email" name="email">
         <label><input type="checkbox" name="news"> Subscribe to the newsletter</label>
         <button type="button" data-testid="save-profile">Save profile</button>
       </form>`,
    ),
  '/chart': () => layout('Chart', `<h1>Live chart</h1><canvas id="c" width="300" height="150"></canvas>`),
};
const PRIVATE = new Set(['/dashboard', '/products', '/profile', '/chart']);

export function startServer(port = 4173) {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const signedIn = /(?:^|;\s*)session=1/.test(req.headers.cookie ?? '');
    const send = (status, html, headers = {}) => {
      res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', ...headers });
      res.end(html);
    };

    if (url.pathname === '/login' && req.method === 'POST') {
      let body = '';
      for await (const chunk of req) body += chunk;
      const form = new URLSearchParams(body);
      if (form.get('user') === USER && form.get('pass') === PASS) {
        res.writeHead(302, { location: '/dashboard', 'set-cookie': 'session=1; Path=/; HttpOnly' });
        return res.end();
      }
      return send(401, pages['/login'](req, 'Invalid username or password'));
    }
    if (url.pathname === '/logout') {
      res.writeHead(302, { location: '/login', 'set-cookie': 'session=; Path=/; Max-Age=0' });
      return res.end();
    }
    if (url.pathname === '/files/report.pdf') return send(200, '%PDF-1.4 fake', { 'content-type': 'application/pdf' });

    const product = /^\/products\/(\d+)$/.exec(url.pathname);
    const isPrivate = PRIVATE.has(url.pathname) || product;
    if (isPrivate && !signedIn) {
      res.writeHead(302, { location: '/login' });
      return res.end();
    }
    if (product) {
      const p = PRODUCTS.find((x) => x.id === Number(product[1]));
      if (!p) return send(404, layout('Not found', '<h1>Not found</h1>'));
      return send(200, layout(`${p.name} | Demo Shop`, `<h1>${p.name}</h1><p>$${p.price}</p><button>Add to cart</button> <a href="/products">Back to products</a>`));
    }
    const page = pages[url.pathname];
    if (page) return send(200, page(req));
    return send(404, layout('Not found', '<h1>Not found</h1>'));
  });
  return new Promise((resolve) => server.listen(port, () => resolve(server)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 4173);
  await startServer(port);
  console.log(`Demo site on http://localhost:${port}   (login: ${USER} / ${PASS})`);
}
