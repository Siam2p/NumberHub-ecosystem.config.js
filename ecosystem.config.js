module.exports = {
  apps: [
    {
      name: 'numberhub-api',
      cwd: '/root/bot/numberhub/backend',
      script: 'src/server.js',
      env: {
        NODE_ENV: 'production',
        PORT: 5000,
      },
    },
    {
      name: 'numberhub-ui',
      cwd: '/root/bot/numberhub/dashboard',
      script: 'npx',
      args: 'vite preview --host 0.0.0.0 --port 5173',
    },
    {
      name: 'bot13',
      cwd: '/root/bot13/orange-carrier-telegram-bot',
      script: '.venv/bin/python',
      args: 'bot.py',
      interpreter: 'none',
    },
  ],
};
