#!/bin/sh
# Builds the two images, charge-service:dev and fake-provider:dev, in the Docker engine this shell
# talks to. Needs the jars first: `./mvnw -DskipTests package`.
# The build folder is a temporary one holding only the jar, so the engine is not sent the whole
# `target/` folder.
set -e
root=$(cd "$(dirname "$0")/.." && pwd)

build() {
    jar=$1; dockerfile=$2; tag=$3
    [ -f "$jar" ] || { echo "missing $jar: run ./mvnw -DskipTests package first" >&2; exit 1; }
    tmp=$(mktemp -d)
    cp "$jar" "$tmp/"
    docker build -f "$root/deploy/docker/$dockerfile" -t "$tag" "$tmp"
    rm -rf "$tmp"
}

build "$root/service/target/charge-service.jar" service.Dockerfile charge-service:dev
build "$root/provider/target/fake-provider-exec.jar" provider.Dockerfile fake-provider:dev
docker images --format '{{.Repository}}:{{.Tag}} {{.Size}}' | grep -E '^(charge-service|fake-provider):dev'
