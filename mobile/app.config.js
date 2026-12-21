// Adds the Firebase file that Android push notifications need, without committing it.
// On EAS it comes from the file variable GOOGLE_SERVICES_JSON; locally from
// ./google-services.json if that file is present (it is git-ignored).
const fs = require("fs");
const path = require("path");

module.exports = ({ config }) => {
  const local = path.join(__dirname, "google-services.json");
  const googleServicesFile =
    process.env.GOOGLE_SERVICES_JSON || (fs.existsSync(local) ? "./google-services.json" : undefined);
  return {
    ...config,
    android: { ...config.android, ...(googleServicesFile ? { googleServicesFile } : {}) },
  };
};
