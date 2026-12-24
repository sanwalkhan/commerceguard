import { Client } from "pg";

export default async function globalSetup() {
  const client = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  await client.connect();
  await client.query('TRUNCATE "User", "ApiUsageLog", "Session", "SignInAttempt", "CallReservation" CASCADE');
  await client.end();
}
