{
"buildCommand": "",
"outputDirectory": ".",
"functions": {
"api/store.js": {
"memory": 1024,
"maxDuration": 15
}
},
"headers": \[
{
"source": "/api/(.*)",
"headers": \[
{ "key": "Cache-Control", "value": "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0" },
{ "key": "CDN-Cache-Control", "value": "no-store" },
{ "key": "Vercel-CDN-Cache-Control", "value": "no-store" }
\]
}
\],
"rewrites": \[
{ "source": "/api/(.*)", "destination": "/api/\$1" },
{ "source": "/(.\*)", "destination": "/index.html" }
\]
}