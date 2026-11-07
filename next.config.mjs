/** @type {import('next').NextConfig} */
export default {
  reactStrictMode: true,
  serverExternalPackages: ['@electric-sql/pglite', 'linkedom'],
  outputFileTracingIncludes: { '/api/**': ['./supabase/migrations/**', './prompts/**', './public/app/taxonomy.json'] },
  async rewrites() {
    return { beforeFiles: [{ source: '/', destination: '/app/index.html' }] };
  },
  async headers() {
    return [{ source: '/:path*', headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
    ] }];
  },
};
