FROM composer@sha256:e9b7acaf51666397cca0df2e570b7e1bf01a3bb8154737244025b6e215baaa0e AS composer

# FrankenPHP 1.x with PHP 8.4, classic (non-worker) mode.
FROM dunglas/frankenphp@sha256:51d70a261599592f30930de11aff2621e81853121349b7a0becea105ed46052f
RUN install-php-extensions intl pdo_pgsql zip
COPY --from=composer /usr/bin/composer /usr/bin/composer
ENV SERVER_NAME=:80 COMPOSER_ALLOW_SUPERUSER=1
WORKDIR /app
