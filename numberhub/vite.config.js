import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import https from 'node:https';
import dns from 'node:dns';

// Robust DNS resolver using Google and Cloudflare DNS to ensure onrender.com resolves reliably
const resolver = new dns.Resolver();
resolver.setServers(['8.8.8.8', '1.1.1.1']);

const agent = new https.Agent({
  keepAlive: true,
  lookup: (hostname, options, cb) => {
    if (typeof options === 'function') {
      cb = options;
      options = {};
    }
    resolver.resolve4(hostname, (err, addresses) => {
      if (err || !addresses || !addresses.length) {
        // Fallback to Cloudflare edge IP if DNS lookup fails
        const fallback = '216.24.57.18';
        return cb(null, options && options.all ? [{ address: fallback, family: 4 }] : fallback, 4);
      }
      const ip = addresses[0];
      if (options && options.all) {
        return cb(null, [{ address: ip, family: 4 }]);
      }
      return cb(null, ip, 4);
    });
  },
});

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'https://numberhub-backend.onrender.com',
        changeOrigin: true,
        secure: false,
        agent,
      },
    },
  },
});
