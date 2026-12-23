# The fake payment provider as a container: unreliable on purpose, for tests and load runs only.
# Its failure shares come from PROVIDER_ERROR_SHARE, PROVIDER_SLOW_SHARE, PROVIDER_DECLINE_SHARE and
# PROVIDER_LOST_ANSWER_SHARE (Main.java), its port from PROVIDER_PORT (8081 by default) and the address
# it listens on from PROVIDER_BIND_ADDRESS (this machine only by default; a container that other
# containers call sets 0.0.0.0).
# Pinned by digest: the tag moves, and an image built tomorrow would not be the one tested today.
FROM eclipse-temurin:21-jre@sha256:29a28010cbba870b62ada5c495c258393aef8476c9ba886059de4901024bbd6b

RUN useradd --system --uid 10001 --no-create-home app
WORKDIR /app
COPY fake-provider-exec.jar app.jar
USER 10001
EXPOSE 8081
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
