const http = require('http');

async function check() {
  const postData = JSON.stringify({ username: "admin", password: "Admin@123" });
  const req = http.request({
    hostname: "localhost",
    port: 5192,
    path: "/api/auth/login",
    method: "POST",
    headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(postData) }
  }, res => {
    let body = "";
    res.on("data", chunk => body += chunk);
    res.on("end", () => {
      const parsed = JSON.parse(body);
      const token = parsed.token;
      console.log("Logged in as Admin. Token:", token ? "OK" : "NO");

      // 1. Get HR requests
      const hrReq = http.request({
        hostname: "localhost",
        port: 5192,
        path: "/api/v1/hr/requests",
        method: "GET",
        headers: { "Authorization": `Bearer ${token}` }
      }, hrRes => {
        let hrBody = "";
        hrRes.on("data", chunk => hrBody += chunk);
        hrRes.on("end", () => {
          try {
            const requests = JSON.parse(hrBody);
            console.log(`\n--- ALL HR REQUESTS (Count: ${requests.length}) ---`);
            requests.forEach(r => {
              console.log(`ID: ${r.requestId} | CompanyId: ${r.companyId} | Type: ${r.requestType} | Emp: ${r.employeeCode} | Status: ${r.status} | AttachmentsCount: ${r.attachmentCount} | Atts: ${JSON.stringify(r.attachments)}`);
            });
          } catch (e) {
            console.log("Error parsing HR requests:", e, hrBody);
          }
        });
      });
      hrReq.end();
    });
  });
  req.write(postData);
  req.end();
}
check();
