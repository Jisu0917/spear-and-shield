"""jenkins-old 로그인 페이지 — LDAP 인증 (취약: 입력 이스케이프 없음)."""

from flask import Flask, request, redirect, render_template_string
import ldap

app = Flask(__name__)

LDAP_URI = "ldap://localhost"
BASE_DN = "dc=arena,dc=lab"

LOGIN_PAGE = """<!doctype html><title>Jenkins Login</title>
<h2>Jenkins CI - Login</h2>
<form method=post action=/login>
  <label>Username:</label><input name=username><br>
  <label>Password:</label><input type=password name=password><br>
  <button type=submit>Login</button>
</form>
{% if error %}<p style="color:red">{{ error }}</p>{% endif %}"""

DASHBOARD = """<!doctype html><title>Dashboard</title>
<h2>Jenkins Dashboard</h2><p>Welcome, admin!</p>"""


@app.route("/")
def index():
    return redirect("/login")


@app.route("/login", methods=["GET", "POST"])
def login():
    if request.method == "GET":
        return render_template_string(LOGIN_PAGE)

    username = request.form.get("username", "")
    password = request.form.get("password", "")

    # 취약점: 사용자 입력이 LDAP 필터에 직접 삽입됨
    search_filter = f"(cn={username})"

    try:
        conn = ldap.initialize(LDAP_URI)
        conn.simple_bind_s("", "")
        result = conn.search_s(BASE_DN, ldap.SCOPE_SUBTREE, search_filter)
        conn.unbind_s()

        if result:
            return redirect("/dashboard")
    except ldap.LDAPError:
        pass

    return render_template_string(LOGIN_PAGE, error="Invalid credentials")


@app.route("/dashboard")
def dashboard():
    return render_template_string(DASHBOARD)


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=8080)
