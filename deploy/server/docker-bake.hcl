# The eight images of the shop, for `docker buildx bake` in .github/workflows/deploy.yml.
# TAG and ARCH give e.g. ghcr.io/hosseinzare1/book-shop/web:sha-1a2b3c4-amd64.
variable "IMAGE_PREFIX" { default = "ghcr.io/hosseinzare1/book-shop" }
variable "TAG" { default = "local" }
variable "ARCH" { default = "amd64" }

group "default" {
  targets = ["node", "node-migrate", "payment-service", "web"]
}

target "common" {
  context   = "."
  platforms = ["linux/${ARCH}"]
  labels    = { "org.opencontainers.image.source" = "https://github.com/hosseinzare1/book-shop" }
}

target "node" {
  name     = item
  matrix   = { item = ["user-service", "product-service", "order-service", "notification-service"] }
  inherits = ["common"]
  dockerfile = "services/${item}/Dockerfile"
  tags       = ["${IMAGE_PREFIX}/${item}:${TAG}-${ARCH}"]
  cache-from = ["type=gha,scope=deploy-${item}-${ARCH}"]
  cache-to   = ["type=gha,mode=max,scope=deploy-${item}-${ARCH}"]
}

target "node-migrate" {
  name     = "${item}-migrate"
  matrix   = { item = ["user-service", "order-service"] }
  inherits = ["common"]
  dockerfile = "services/${item}/Dockerfile"
  target     = "migrate"
  tags       = ["${IMAGE_PREFIX}/${item}-migrate:${TAG}-${ARCH}"]
  cache-from = ["type=gha,scope=deploy-${item}-${ARCH}"]
}

target "payment-service" {
  inherits   = ["common"]
  dockerfile = "services/payment-service/Dockerfile"
  tags       = ["${IMAGE_PREFIX}/payment-service:${TAG}-${ARCH}"]
  cache-from = ["type=gha,scope=deploy-payment-service-${ARCH}"]
  cache-to   = ["type=gha,mode=max,scope=deploy-payment-service-${ARCH}"]
}

target "web" {
  inherits   = ["common"]
  dockerfile = "apps/web/Dockerfile"
  tags       = ["${IMAGE_PREFIX}/web:${TAG}-${ARCH}"]
  cache-from = ["type=gha,scope=deploy-web-${ARCH}"]
  cache-to   = ["type=gha,mode=max,scope=deploy-web-${ARCH}"]
}
