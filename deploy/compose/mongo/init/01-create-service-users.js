// Runs ONCE, when the mongo volume is empty (official image entrypoint, via mongosh).
// Creates one database + one user per service. Each user is defined INSIDE its
// own database (authSource=<db>) and only has readWrite on that database, so it
// cannot read or list any other service's data.

function createServiceUser(dbName, user, password) {
  const target = db.getSiblingDB(dbName);
  print(`[init] creating user '${user}' with readWrite on '${dbName}'`);
  target.createUser({
    user,
    pwd: password,
    roles: [{ role: 'readWrite', db: dbName }],
  });
  // A database only exists once it holds data; create a marker collection so
  // it shows up for the admin and so the service user has something to see.
  target.createCollection('_init');
}

createServiceUser(
  process.env.PRODUCT_DB_NAME,
  process.env.PRODUCT_DB_USER,
  process.env.PRODUCT_DB_PASSWORD,
);
createServiceUser(
  process.env.NOTIFICATION_DB_NAME,
  process.env.NOTIFICATION_DB_USER,
  process.env.NOTIFICATION_DB_PASSWORD,
);

print('[init] service users ready');
