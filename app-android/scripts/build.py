#!/usr/bin/env python3
"""Build a debug APK and its offline renderer using installed tools."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[1]
SDK = Path(os.environ.get("ANDROID_HOME") or os.environ.get("ANDROID_SDK_ROOT")
           or Path.home() / "Library/Android/sdk")
JAVA = Path(os.environ.get("JAVA_HOME") or "/Applications/Android Studio.app/Contents/jbr/Contents/Home")
BUILD_TOOLS = SDK / "build-tools" / os.environ.get("BUILD_TOOLS_VERSION", "36.0.0")
PLATFORM = SDK / "platforms" / os.environ.get("ANDROID_PLATFORM", "android-37.0") / "android.jar"
OUT = ROOT / "build"
SRC = ROOT / "app/src/main"
ENV = dict(os.environ, JAVA_HOME=str(JAVA))


def run(*args):
    subprocess.run([str(arg) for arg in args], check=True, env=ENV)


def main():
    for path in (JAVA / "bin/javac", PLATFORM, BUILD_TOOLS / "aapt2", BUILD_TOOLS / "d8"):
        if not path.exists():
            sys.exit(f"Missing {path}. Set JAVA_HOME, ANDROID_HOME, ANDROID_PLATFORM or BUILD_TOOLS_VERSION.")
    OUT.mkdir(exist_ok=True)
    for name in ("compiled", "generated", "classes", "dex", "assets"):
        target = OUT / name
        if target.exists():
            shutil.rmtree(target)
        target.mkdir()
    assets = OUT / "assets"
    shutil.copytree(SRC / "assets", assets, dirs_exist_ok=True)
    website = ROOT.parent / "website"
    shutil.copyfile(website / "public/logo.png", assets / "logo.png")
    run("node", ROOT / "renderer/bundle.mjs", assets / "renderer.js")
    run(BUILD_TOOLS / "aapt2", "compile", "--dir", SRC / "res", "-o", OUT / "compiled")
    resources = sorted((OUT / "compiled").glob("*.flat"))
    run(BUILD_TOOLS / "aapt2", "link", "-o", OUT / "resources.apk", "-I", PLATFORM,
        "--manifest", SRC / "AndroidManifest.xml", "-A", assets, "--java", OUT / "generated", *resources)
    sources = sorted((SRC / "java").rglob("*.java")) + sorted((OUT / "generated").rglob("*.java"))
    run(JAVA / "bin/javac", "-encoding", "UTF-8", "--release", "8",
        "-classpath", PLATFORM, "-d", OUT / "classes", *sources)
    run(BUILD_TOOLS / "d8", "--min-api", "23", "--lib", PLATFORM,
        "--output", OUT / "dex", *sorted((OUT / "classes").rglob("*.class")))
    unsigned = OUT / "unsigned.apk"
    shutil.copyfile(OUT / "resources.apk", unsigned)
    with zipfile.ZipFile(unsigned, "a", compression=zipfile.ZIP_DEFLATED) as apk:
        for dex in sorted((OUT / "dex").glob("*.dex")):
            apk.write(dex, dex.name)
    run(BUILD_TOOLS / "zipalign", "-f", "4", unsigned, OUT / "aligned.apk")
    keystore = OUT / "debug.keystore"
    if not keystore.exists():
        run(JAVA / "bin/keytool", "-genkeypair", "-keystore", keystore,
            "-storepass", "android", "-keypass", "android", "-alias", "androiddebugkey",
            "-dname", "CN=Android Debug,O=Android,C=US", "-keyalg", "RSA",
            "-keysize", "2048", "-validity", "10000", "-storetype", "JKS")
    output = OUT / "glimpse-demo-debug.apk"
    run(BUILD_TOOLS / "apksigner", "sign", "--ks", keystore,
        "--ks-pass", "pass:android", "--key-pass", "pass:android", "--out", output, OUT / "aligned.apk")
    run(BUILD_TOOLS / "apksigner", "verify", "--verbose", output)
    run(BUILD_TOOLS / "zipalign", "-c", "4", output)
    print(f"\nAPK: {output} ({output.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
