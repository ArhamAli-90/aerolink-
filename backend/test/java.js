// Finds the Java program for the tests: JAVA_HOME, then ~/.jdks, then PATH.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

exports.java = () => {
  const jdks = path.join(os.homedir(), ".jdks");
  const homes = [process.env.JAVA_HOME, ...(fs.existsSync(jdks) ? fs.readdirSync(jdks).map((d) => path.join(jdks, d)) : [])].filter(Boolean);
  for (const home of homes) {
    for (const name of ["java.exe", "java"]) if (fs.existsSync(path.join(home, "bin", name))) return path.join(home, "bin", name);
  }
  return "java";
};
