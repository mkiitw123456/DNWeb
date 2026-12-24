import pg from "pg";
import { lobbyProjection, lobbyArgs } from "./lobby-state.js";
import { recordRead, saveTraffic } from "./traffic.js";
const rootCertificate = '-----BEGIN CERTIFICATE-----\nMIIDxDCCAqygAwIBAgIUbLxMod62P2ktCiAkxnKJwtE9VPYwDQYJKoZIhvcNAQEL\nBQAwazELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5l\ndyBDYXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJh\nc2UgUm9vdCAyMDIxIENBMB4XDTIxMDQyODEwNTY1M1oXDTMxMDQyNjEwNTY1M1ow\nazELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5ldyBD\nYXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJhc2Ug\nUm9vdCAyMDIxIENBMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAqQXW\nQyHOB+qR2GJobCq/CBmQ40G0oDmCC3mzVnn8sv4XNeWtE5XcEL0uVih7Jo4Dkx1Q\nDmGHBH1zDfgs2qXiLb6xpw/CKQPypZW1JssOTMIfQppNQ87K75Ya0p25Y3ePS2t2\nGtvHxNjUV6kjOZjEn2yWEcBdpOVCUYBVFBNMB4YBHkNRDa/+S4uywAoaTWnCJLUi\ncvTlHmMw6xSQQn1UfRQHk50DMCEJ7Cy1RxrZJrkXXRP3LqQL2ijJ6F4yMfh+Gyb4\nO4XajoVj/+R4GwywKYrrS8PrSNtwxr5StlQO8zIQUSMiq26wM8mgELFlS/32Uclt\nNaQ1xBRizkzpZct9DwIDAQABo2AwXjALBgNVHQ8EBAMCAQYwHQYDVR0OBBYEFKjX\nuXY32CztkhImng4yJNUtaUYsMB8GA1UdIwQYMBaAFKjXuXY32CztkhImng4yJNUt\naUYsMA8GA1UdEwEB/wQFMAMBAf8wDQYJKoZIhvcNAQELBQADggEBAB8spzNn+4VU\ntVxbdMaX+39Z50sc7uATmus16jmmHjhIHz+l/9GlJ5KqAMOx26mPZgfzG7oneL2b\nVW+WgYUkTT3XEPFWnTp2RJwQao8/tYPXWEJDc0WVQHrpmnWOFKU/d3MqBgBm5y+6\njB81TU/RG2rVerPDWP+1MMcNNy0491CTL5XQZ7JfDJJ9CCmXSdtTl4uUQnSuv/Qx\nCea13BX2ZgJc7Au30vihLhub52De4P/4gonKsNHYdbWjg7OWKwNv/zitGDVDB9Y2\nCMTyZKG3XEu5Ghl1LEnI3QmEKsqaCLv12BnVjbkSeZsMnevJPs1Ye6TjjJwdik5P\no/bKiIz+Fq8=\n-----END CERTIFICATE-----\n';

export const usePostgres = () => Boolean(process.env.DDSTAR_DATABASE_URL);
let pool;
export function plazaConnection() {
  const url=new URL(process.env.DDSTAR_DATABASE_URL);
  return new pg.Client({host:url.hostname,port:5432,user:decodeURIComponent(url.username),
    password:decodeURIComponent(url.password),database:"postgres",ssl:{ca:rootCertificate,rejectUnauthorized:true},
    connectionTimeoutMillis:6000,query_timeout:5000,keepAlive:true});
}
function connection() {
  if (!pool) {
    const url = new URL(process.env.DDSTAR_DATABASE_URL);
    const schema = process.env.VERCEL ? "ddstar" : process.env.DDSTAR_TEST_SCHEMA || "ddstar";
    if (!/^ddstar(?:_qa_[a-z0-9]+)?$/.test(schema)) throw Error("Invalid database schema");
    pool = new pg.Pool({host:url.hostname, port:Number(url.port || 5432), user:decodeURIComponent(url.username),
      password:decodeURIComponent(url.password), database:"postgres", max:3, idleTimeoutMillis:10000,
      connectionTimeoutMillis:8000, ssl:{ca:rootCertificate,rejectUnauthorized:true}});
    pool.on("error", error => console.error("Database connection closed",error.code));
  }
  return pool;
}
// One autocommit statement, no result rows or extra transaction round trips.
let confirmedTraffic = false;
export async function flushTraffic(rows) {
  const schema = process.env.VERCEL ? "ddstar" : process.env.DDSTAR_TEST_SCHEMA || "ddstar";
  await saveTraffic(connection(),rows,schema);
  if (!confirmedTraffic && process.env.VERCEL && rows.some(row=>row.bytes>0)) {
    confirmedTraffic=true;
    console.info("db_usage traffic_batch recorded");
  }
}
export async function pgTransaction(work) {
  const schema = process.env.VERCEL ? "ddstar" : process.env.DDSTAR_TEST_SCHEMA || "ddstar";
  for (let attempt=0;;attempt++) {
    const client=await connection().connect();
    const stream=client.connection?.stream;
    const before=stream?.bytesRead;
    try {
      await client.query("begin isolation level serializable");
      await client.query("select set_config('search_path',$1,true)", [schema+",pg_catalog"]);
      const {rows}=await client.query("select active from cutover where id=true");
      if (!rows[0]?.active) throw Object.assign(Error("資料庫切換中，請稍後重試"),{status:503});
      const result=await work(client);
      await client.query("commit");
      return result;
    } catch(error) {
      await client.query("rollback").catch(()=>{});
      if (!["40001","40P01"].includes(error.code) || attempt>=5) throw error;
    } finally {
      recordRead(stream?.bytesRead-before);
      client.release();
    }
    await new Promise(resolve=>setTimeout(resolve,10*(attempt+1)+Math.random()*20));
  }
}
export async function getDoc(c,path) {
  return (await c.query("select body from documents where path=$1",[path])).rows[0]?.body ?? null;
}
// Only used for the two large shared documents. Every read still validates its
// version inside the caller's transaction. Callers can freely mutate their copy.
const sharedDocuments = new Map();
export async function getVersionedDoc(c, path) {
  const cached = sharedDocuments.get(path);
  const version = cached && Date.now() < cached.until ? cached.version : null;
  const {rows:[row]} = await c.query(`
    select tableoid::text || '/' || xmin::text as version,
      case when tableoid::text || '/' || xmin::text = $2 then null else body end as body
    from documents where path=$1`, [path, version]);
  if (!row) return null;
  if (row.version === version) return structuredClone(cached.body);
  sharedDocuments.set(path, {version:row.version, body:structuredClone(row.body), until:Date.now()+300000});
  return row.body;
}
export async function guildDoc(c) {
  const guild=await getVersionedDoc(c,"dnweb/state");
  if (!guild) throw Object.assign(Error("公會資料尚未就緒"),{status:503});
  return guild;
}
export async function putDoc(c,path,body) {
  await c.query("insert into documents(path,body) values($1,$2) on conflict(path) do update set body=excluded.body",[path,JSON.stringify(body)]);
}

// Only public directory fields leave Postgres; session checks read one actor separately.
export async function guildDirectory(c, ids = null) {
  const { rows } = await c.query(`select u->>'id' as id, u->>'username' as username,
    u->>'nickname' as nickname, u->'active' as active, coalesce(u->>'discordId','') as "discordId"
    from documents cross join lateral jsonb_array_elements(body->'users') u
    where path='dnweb/state' and ($1::text[] is null or u->>'id'=any($1))`, [ids]);
  return rows;
}

// Shared by the session fast path and the transaction that reads the actual draw.
// Only server-issued public versions match. Pending reveal and settlement timeouts
// must still be checked even if no writer has changed the stored revision.
export const raffleUnchangedSql = (revision, now) => `case
  when f.body->>'active'='false' then ${revision} = ('closed:' || (f.body->>'revision'))
  when f.body->>'active'='true' and f.body->>'delivery' is null then
    case when f.body->>'spin' is null then
      ${revision} = f.body->>'revision' and (f.body->>'checkedAt')::bigint > ${now}::bigint - 60000
    else ${revision} = ('won:' || (f.body->>'revision')) and (f.body #>> '{spin,end}')::numeric <= ${now}::bigint
    end
  else false end`;

export async function guildActor(c, id, raffleRevision = null, lobby = false) {
  // A spectator with a current revision needs only the session check, not a second transaction.
  const poll = raffleRevision !== null;
  return (await c.query(`select
      jsonb_build_object('id',u->'id','active',u->'active','admin',u->'admin','discordId',u->'discordId',
        'version',u->'version','review',u->'review','username',u->'username','nickname',u->'nickname','onboardingCompleted',u->'onboardingCompleted','discordSetupDone',u->'discordSetupDone')
      ${lobby && !poll ? lobbyProjection : ""}
      ${poll ? `|| jsonb_build_object('raffleUnchanged',exists(
        select 1 from documents f where f.path='guild_activity/raffle'
        and ${raffleUnchangedSql("$2","$3")}))` : ""} as actor
      from documents cross join lateral jsonb_array_elements(body->'users') u
      where path='dnweb/state' and u->>'id'=$1 limit 1`,poll?[id,raffleRevision,Date.now()]:lobby?lobbyArgs(id):[id])).rows[0]?.actor;
}
