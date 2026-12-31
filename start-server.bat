@echo off
rem Builds and starts AeroLink (website + Java backend) at http://localhost:8080
setlocal
cd /d "%~dp0"
set "JAVA_BIN="
for /d %%D in ("%USERPROFILE%\.jdks\jdk-21*") do set "JAVA_BIN=%%D\bin\"
if defined JAVA_HOME if exist "%JAVA_HOME%\bin\javac.exe" set "JAVA_BIN=%JAVA_HOME%\bin\"
"%JAVA_BIN%javac" -version >nul 2>&1
if errorlevel 1 (
  echo Java 21 is needed. Get it free from https://adoptium.net and run this file again.
  pause
  exit /b 1
)
"%JAVA_BIN%javac" -encoding UTF-8 -cp "backend\lib\*" -d backend\out backend\src\aerolink\*.java
if errorlevel 1 (pause & exit /b 1)
copy /y backend\src\schema.sql backend\out >nul
"%JAVA_BIN%java" -cp "backend\out;backend\lib\*" aerolink.Server
if errorlevel 1 pause
