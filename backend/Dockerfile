FROM golang:1.27.4-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /service911 .

FROM alpine:3.24
RUN apk add --no-cache ca-certificates
COPY --from=build /service911 /usr/local/bin/service911
USER 65532:65532
EXPOSE 8080
ENTRYPOINT ["service911"]
