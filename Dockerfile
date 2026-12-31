# Builds the Java backend and packs it with the website files.
FROM eclipse-temurin:21-jdk AS build
WORKDIR /src
COPY backend/ backend/
RUN javac -encoding UTF-8 -cp "backend/lib/*" -d out backend/src/aerolink/*.java && cp backend/src/schema.sql out/

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /src/out out/
COPY backend/lib/ lib/
COPY *.html *.js *.css manifest.json web/
COPY frames/ web/frames/
COPY images/ web/images/
COPY icons/ web/icons/
ENV AEROLINK_WEB_ROOT=/app/web AEROLINK_DB=/data/aerolink PORT=8080
EXPOSE 8080
CMD ["java", "-XX:MaxRAMPercentage=50", "-cp", "out:lib/*", "aerolink.Server"]
