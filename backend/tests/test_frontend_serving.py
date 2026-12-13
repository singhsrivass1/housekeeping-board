from pathlib import Path

from app import main


def test_frontend_is_served_with_spa_fallback(client, tmp_path, monkeypatch):
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text("<p>app</p>")
    (dist / "assets" / "app.js").write_text("console.log('hi')")
    (tmp_path / "secret.txt").write_text("not public")
    monkeypatch.setattr(main, "FRONTEND_DIST", dist)

    assert client.get("/").text == "<p>app</p>"
    assert client.get("/review").text == "<p>app</p>"  # a screen of the app gets index.html
    assert client.get("/assets/app.js").text == "console.log('hi')"  # a real file from the build

    # A path that tries to climb out of dist gets index.html, never the file outside.
    assert Path(main.frontend("../secret.txt").path) == dist.resolve() / "index.html"

    response = client.get("/api/nope")
    assert response.status_code == 404
    assert response.json() == {"detail": "Not Found"}  # unknown API paths stay JSON
