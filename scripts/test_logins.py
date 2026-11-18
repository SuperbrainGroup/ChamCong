import urllib.request
import json

users = [
    ('admin', 'Admin@123'),
    ('hr', 'Hr@123456'),
    ('nv01', 'Nv@123456')
]

for u, p in users:
    data = json.dumps({'username': u, 'password': p}).encode('utf-8')
    req = urllib.request.Request('http://localhost:5192/api/auth/login', data=data, headers={'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req) as resp:
            body = json.loads(resp.read().decode('utf-8'))
            user_data = body.get('user', {})
            print(f"SUCCESS: {u} -> Role: {user_data.get('role')}, Name: {user_data.get('fullName')}, MustChange: {user_data.get('mustChangePassword')}")
    except Exception as e:
        print(f"FAIL {u}: {e}")

