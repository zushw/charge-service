# The service as a container: the jar that `./mvnw -DskipTests package` builds, on a Java 21 runtime.
# Built by deploy/build-images.sh, whose build folder holds only the jar.
# Everything the service needs arrives as environment variables (see .env.example); nothing is baked
# in, and the image carries no `local` profile and no key.
FROM eclipse-temurin:21-jre

# A fixed numeric user, so a cluster can refuse to run it as root without guessing a name.
RUN useradd --system --uid 10001 --no-create-home app
WORKDIR /app
COPY charge-service.jar app.jar
USER 10001
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
