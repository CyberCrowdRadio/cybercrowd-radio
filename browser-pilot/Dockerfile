FROM node:22-alpine AS build
WORKDIR /build
COPY browser-pilot/package.json browser-pilot/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY browser-pilot/*.mjs browser-pilot/pilot.css ./
RUN npm test && npm run build
COPY channels.html /build/channels.html
RUN sed -i '/<\/head>/i\  <link rel="stylesheet" href="/browser-pilot/pilot.css">\n  <script type="module" src="/browser-pilot/pilot.js"></script>' /build/channels.html

FROM caddy:2-alpine
COPY browser-pilot/Caddyfile /etc/caddy/Caddyfile
COPY *.js *.css *.html *.svg *.jpg *.png /srv/radio/
COPY --from=build /build/channels.html /srv/radio/channels.html
COPY --from=build /build/dist/pilot.js /srv/radio/browser-pilot/pilot.js
COPY --from=build /build/pilot.css /srv/radio/browser-pilot/pilot.css
