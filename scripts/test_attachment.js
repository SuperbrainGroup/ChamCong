const http = require('http');

async function testAttachment() {
  // Login as Admin
  const postData = JSON.stringify({ username: "admin", password: "Admin@123" });
  const loginReq = http.request({
    hostname: "localhost",
    port: 5192,
    path: "/api/auth/login",
    method: "POST",
    headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(postData) }
  }, res => {
    let body = "";
    res.on("data", c => body += c);
    res.on("end", () => {
      const token = JSON.parse(body).token;
      console.log("Token obtained.");

      // Test attachment 1, 2, 3 with Bearer header and with ?token= query param
      [1, 2, 3].forEach(attId => {
        // Query param test
        const qReq = http.request({
          hostname: "localhost",
          port: 5192,
          path: `/api/v1/attachments/${attId}?token=${encodeURIComponent(token)}`,
          method: "GET"
        }, qRes => {
          console.log(`[Query Token] Attachment ${attId}: HTTP ${qRes.statusCode} (${qRes.headers['content-type']})`);
          if (qRes.statusCode !== 200) {
            let errBody = "";
            qRes.on("data", d => errBody += d);
            qRes.on("end", () => console.log(`   Error: ${errBody}`));
          }
        });
        qReq.end();

        // Bearer header test
        const bReq = http.request({
          hostname: "localhost",
          port: 5192,
          path: `/api/v1/attachments/${attId}`,
          method: "GET",
          headers: { "Authorization": `Bearer ${token}` }
        }, bRes => {
          console.log(`[Bearer Header] Attachment ${attId}: HTTP ${bRes.statusCode} (${bRes.headers['content-type']})`);
        });
        bReq.end();
      });
    });
  });
  loginReq.write(postData);
  loginReq.end();
}
testAttachment();

