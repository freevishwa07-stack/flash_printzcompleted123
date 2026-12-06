import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  for (const [key, value] of Object.entries(env)) {
    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }

  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'flash-printz-api-dev-middleware',
        configureServer(server) {
          server.middlewares.use(async (req, res, next) => {
            const urlPath = (req.url || '').split('?')[0];
            if (!urlPath.startsWith('/api/')) {
              return next();
            }

            const routeMap: Record<string, string> = {
              '/api/admin/studio': '/api/admin/studio.ts',
              '/api/auth/signup': '/api/auth/signup.ts',
              '/api/auth/verify-admin-key': '/api/auth/verify-admin-key.ts',
              '/api/checkout/create-session': '/api/checkout/create-session.ts',
              '/api/checkout/verify-session': '/api/checkout/verify-session.ts',
              '/api/products': '/api/products/index.ts',
            };

            const modulePath = routeMap[urlPath];
            if (!modulePath) {
              res.statusCode = 404;
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
              res.end(JSON.stringify({ error: 'API route not found.' }));
              return;
            }

            try {
              const mod = await server.ssrLoadModule(modulePath);
              await mod.default(req, res);
            } catch (err) {
              if (!res.writableEnded) {
                res.statusCode = 500;
                res.setHeader('Content-Type', 'application/json; charset=utf-8');
                res.end(
                  JSON.stringify({
                    error: err instanceof Error ? err.message : 'Internal API error',
                  })
                );
              }
            }
          });
        },
      },
    ],
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true,
      hmr: false,
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            react: ['react', 'react-dom', 'react-router-dom'],
            supabase: ['@supabase/supabase-js'],
            icons: ['lucide-react'],
          },
        },
      },
    },
  };
});
