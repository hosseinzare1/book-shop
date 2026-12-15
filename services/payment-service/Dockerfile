FROM --platform=$BUILDPLATFORM golang:1.27.4-bookworm AS build
WORKDIR /src
COPY services/payment-service/go.mod services/payment-service/go.sum ./
RUN go mod download
COPY services/payment-service/cmd ./cmd
COPY services/payment-service/internal ./internal
ARG TARGETOS TARGETARCH
RUN --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags="-s -w" -o /server ./cmd/server

FROM gcr.io/distroless/static-debian13:nonroot
COPY --from=build /server /server
USER nonroot:nonroot
EXPOSE 4004 5004
ENTRYPOINT ["/server"]
