// Process-local Discord fixture for HTTP integration tests only.
const realFetch = globalThis.fetch;
export const vipId = n => String(810000000000000000n + BigInt(n));
export function installDiscordFixture() {
  globalThis.fetch = async (url, options) => {
    if (String(url).startsWith("https://discord.com/api/v10/guilds/")) {
      const members = [vipId(0),"123456789012345678",...Array.from({length:24},(_,i)=>vipId(i+1))]
        .map(id=>({user:{id,username:id},roles:["1559201656636309604"]}));
      const list = String(url).includes("members?");
      const data = list ? members : members.find(m=>String(url).endsWith("/"+m.user.id));
      return Response.json(data || {},{status:data ? 200 : 404});
    }
    if (String(url).startsWith("https://discord.com/")) return Response.json({code:50007},{status:403});
    return realFetch(url,options);
  };
}
installDiscordFixture();
