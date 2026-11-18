const http = require('http');

async function testHrReqs() {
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

      // 1. No branch
      http.get({
        hostname: "localhost",
        port: 5192,
        path: "/api/v1/hr/requests?type=REGULARIZATION",
        headers: { "Authorization": `Bearer ${token}` }
      }, r1 => {
        let b1 = "";
        r1.on("data", d => b1 += d);
        r1.on("end", () => {
          console.log("No branch count:", JSON.parse(b1).length);
        });
      });

      // 2. Branch = SUPERBRAIN
      http.get({
        hostname: "localhost",
        port: 5192,
        path: "/api/v1/hr/requests?type=REGULARIZATION&branch=SUPERBRAIN",
        headers: { "Authorization": `Bearer ${token}` }
      }, r2 => {
        let b2 = "";
        r2.on("data", d => b2 += d);
        r2.on("end", () => {
          console.log("Branch SUPERBRAIN count:", JSON.parse(b2).length);
        });
      });

      // 3. Branch = SPBQ9
      http.get({
        hostname: "localhost",
        port: 5192,
        path: "/api/v1/hr/requests?type=REGULARIZATION&branch=SPBQ9",
        headers: { "Authorization": `Bearer ${token}` }
      }, r3 => {
        let b3 = "";
        r3.on("data", d => b3 += d);
        r3.on("end", () => {
          console.log("Branch SPBQ9 count:", JSON.parse(b3).length);
        });
      });
    });
  });
  loginReq.write(postData);
  loginReq.end();
}
testHrReqs();

