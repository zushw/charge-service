# The fake payment provider as a container: unreliable on purpose, for tests and load runs only.
# Its failure shares come from PROVIDER_ERROR_SHARE, PROVIDER_SLOW_SHARE, PROVIDER_DECLINE_SHARE and
# PROVIDER_LOST_ANSWER_SHARE (Main.java), and its port from PROVIDER_PORT (8081 by default).
FROM eclipse-temurin:21-jre

RUN useradd --system --uid 10001 --no-create-home app
WORKDIR /app
COPY fake-provider-exec.jar app.jar
USER 10001
EXPOSE 8081
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
