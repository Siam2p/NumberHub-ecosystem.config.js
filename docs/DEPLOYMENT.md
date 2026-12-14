# NumberHub — Deployment & Operations Guide

## 1. Prerequisites
- Node.js >= 18.0.0 (Node 20+ Recommended)
- MongoDB >= 6.0 (or MongoDB Atlas cluster)
- Telegram Bot Token (obtained from [@BotFather](https://t.me/BotFather))

---

## 2. Local Development

### Step 1: Clone / Navigate to project
```bash
cd c:\Users\Siam\Desktop\bot
```

### Step 2: Configure Backend
```bash
cd backend
cp .env.example .env
# Open .env and insert your real BOT_TOKEN if testing with Telegram live:
# BOT_TOKEN=1234567890:ABCdefGhIJKlmNoPQRstuVWXyz
```

### Step 3: Seed Database
```bash
npm run seed
```
Creates default admin:
- Email: `admin@numberhub.local`
- Password: `Admin123456!`
- Seeds 6 countries and 20 authorized numbers.

### Step 4: Start Backend
```bash
npm run dev
# Server runs on http://localhost:5000
```

### Step 5: Start Admin Dashboard
```bash
cd ../dashboard
npm run dev
# Dashboard opens on http://localhost:5173
```

---

## 3. Production Deployment with Docker & PM2

### PM2 Process Manager
```bash
npm install -g pm2
cd backend
pm2 start src/server.js --name "numberhub-api" -i max
pm2 save
```

### Dashboard Production Build & Nginx
```bash
cd dashboard
npm run build
# Copies dist/ to your Nginx web root (e.g. /var/www/html/numberhub)
```

Sample Nginx Configuration:
```nginx
server {
    listen 80;
    server_name hub.yourdomain.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name hub.yourdomain.com;

    ssl_certificate /etc/letsencrypt/live/hub.yourdomain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/hub.yourdomain.com/privkey.pem;

    root /var/www/html/numberhub/dist;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location /api/ {
        proxy_pass http://127.0.0.1:5000/api/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

---

## 4. Telegram Webhook Mode (Optional for Production)
In high-concurrency production deployments, Telegraf can be switched from Long Polling to Webhooks:
```javascript
// In src/bot/index.js
bot.launch({
  webhook: {
    domain: 'https://hub.yourdomain.com',
    hookPath: '/api/bot/webhook',
  },
});
```

---

## 5. Security Checklist
- [x] Change `ADMIN_PASSWORD` in `.env` immediately after initial deployment.
- [x] Set strong random string for `JWT_SECRET`.
- [x] Ensure `.env` is never checked into Git.
- [x] Enable SSL/TLS encryption for all HTTP and Webhook traffic.
- [x] Keep `MESSAGE_RETENTION_DAYS` set according to your jurisdiction's privacy requirements.
