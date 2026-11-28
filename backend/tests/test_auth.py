from tests.conftest import guest, unique


def auth(tok: str) -> dict:
    return {"Authorization": f"Bearer {tok}"}


def test_register_login_me(client):
    name = unique()
    r = client.post("/api/auth/register", json={"username": name, "password": "hunter22!", "display_name": "Ada"})
    assert r.status_code == 201
    r = client.post("/api/auth/login", json={"username": name.upper(), "password": "hunter22!"})
    assert r.status_code == 200
    me = client.get("/api/auth/me", headers=auth(r.json()["access_token"])).json()
    assert me["display_name"] == "Ada" and me["is_guest"] is False


def test_duplicate_username_and_bad_password(client):
    name = unique()
    client.post("/api/auth/register", json={"username": name, "password": "password1"})
    assert client.post("/api/auth/register", json={"username": name, "password": "password1"}).status_code == 409
    assert client.post("/api/auth/login", json={"username": name, "password": "nope-nope"}).status_code == 401


def test_validation(client):
    assert client.post("/api/auth/register", json={"username": "a!", "password": "password1"}).status_code == 422
    assert client.post("/api/auth/register", json={"username": unique(), "password": "short"}).status_code == 422
    assert client.post("/api/auth/guest", json={"display_name": "   "}).status_code == 422


def test_guest_claim_keeps_identity_and_revokes_old_tokens(client):
    g = guest(client, "Guesty")
    r = client.post(
        "/api/auth/claim", json={"username": unique(), "password": "password1"}, headers=auth(g["access_token"])
    )
    assert r.status_code == 200
    assert r.json()["user"]["id"] == g["user"]["id"] and r.json()["user"]["is_guest"] is False
    assert client.get("/api/auth/me", headers=auth(g["access_token"])).status_code == 401
    assert client.get("/api/auth/me", headers=auth(r.json()["access_token"])).status_code == 200


def test_refresh_and_logout(client):
    g = guest(client)
    r = client.post("/api/auth/refresh", json={"refresh_token": g["refresh_token"]})
    assert r.status_code == 200
    assert client.post("/api/auth/refresh", json={"refresh_token": g["access_token"]}).status_code == 401
    assert client.post("/api/auth/logout", headers=auth(r.json()["access_token"])).status_code == 204
    assert client.post("/api/auth/refresh", json={"refresh_token": r.json()["refresh_token"]}).status_code == 401


def test_requires_auth(client):
    assert client.get("/api/auth/me").status_code == 401
