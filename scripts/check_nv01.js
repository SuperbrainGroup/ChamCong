const http = require('http');
const postData = JSON.stringify({ username: "admin", password: "Admin@123" });
const req = http.request({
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
    const empReq = http.request({
      hostname: "localhost",
      port: 5192,
      path: "/api/companies",
      method: "GET",
      headers: { "Authorization": `Bearer ${token}` }
    }, empRes => {
      let b = "";
      empRes.on("data", c => b += c);
      empRes.on("end", async () => {
        const comps = JSON.parse(b);
        for (const c of comps) {
          const reqC = http.request({
            hostname: "localhost",
            port: 5192,
            path: `/api/companies/${c.id}/employees`,
            method: "GET",
            headers: { "Authorization": `Bearer ${token}` }
          }, r => {
            let bodyC = "";
            r.on("data", chunk => bodyC += chunk);
            r.on("end", () => {
              const emps = JSON.parse(bodyC);
              const found = emps.find(e => e.employeeCode.toUpperCase() === 'NV01');
              if (found) {
                console.log(`NV01 is in Company ${c.code} (Id: ${c.id})`);
              }
            });
          });
          reqC.end();
        }
      });
    });
    empReq.end();
  });
});
req.write(postData);
req.end();
