FROM containers.enterprise.ghe.com/fio/nginx1.31.8_wizbase-1.31.8_20270516_r1:latest

ARG PROJECT_PATH

COPY dist/ahoy-frontend/browser /opt/app-root/src/ahoy-frontend

RUN rm /etc/nginx/conf.d/default.conf
COPY nginx.conf /etc/nginx/conf.d/server.conf

USER root

RUN mkdir -p /etc/nginx/external/ssl \
    && chown -R 1001:0 /etc/nginx/external /var/log/nginx /var/cache/nginx /var/run \
    && chmod -R g+rwX /etc/nginx/external /var/log/nginx /var/cache/nginx /var/run

EXPOSE 4200

USER 1001

CMD ["nginx", "-g", "daemon off;"]
