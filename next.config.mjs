import withPWA from '@ducanh2912/next-pwa'

// docker-compose.prod.yml routes Cloudflare's tunnel straight at this app, so
// nothing ever reads nginx.prod.conf in production: the headers have to be set
// here or they are simply absent.
const baseSecurityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
]

/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ['@prisma/client'],
  output: 'standalone',
  async headers() {
    return [
      {
        // LIFF is deliberately excluded: it is loaded inside LINE's webview and
        // must stay framable there.
        source: '/((?!liff).*)',
        headers: [...baseSecurityHeaders, { key: 'X-Frame-Options', value: 'DENY' }],
      },
      {
        source: '/liff/:path*',
        headers: [
          ...baseSecurityHeaders,
          { key: 'Content-Security-Policy', value: "frame-ancestors https://liff.line.me https://*.line.me" },
        ],
      },
    ]
  },
  transpilePackages: [
    'antd',
    'rc-util',
    '@ant-design/icons',
    '@ant-design/cssinjs-utils',
    '@ant-design/nextjs-registry',
    'rc-pagination',
    'rc-picker',
    'rc-notification',
    'rc-tooltip',
    'rc-tree',
    'rc-table',
  ],
}

export default withPWA({
  dest: 'public',
  cacheOnFrontEndNav: true,
  aggressiveFrontEndNavCaching: true,
  reloadOnOnline: true,
  disable: process.env.NODE_ENV === 'development',
  fallbacks: {
    document: '/offline',
  },
})(nextConfig)
