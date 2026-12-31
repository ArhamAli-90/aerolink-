# AeroLink Android app

App website ke wahi pages dikhati hai, lekin apne alag look mein (`app-mobile.css`).
Login aur booking ke liye Java server ka chalna zaroori hai.

## 1. Kholein

Android Studio > **Open** > `AeroLinkAndroid` folder. Gradle Sync poora hone dein.

## 2. Apne PC ke server ke sath test karein

1. Project ke main folder mein `start-server.bat` chalayein.
2. Phone USB se lagayein (USB debugging on) ya emulator kholein.
3. Android Studio ke Terminal mein: `adb reverse tcp:8080 tcp:8080`
4. **Run** dabayein. Debug app khud `http://localhost:8080` kholti hai.

## 3. Doosron ko dene wali APK

1. Pehle Java server online hona chahiye (main `README.md` dekhein).
2. `app/src/main/res/values/strings.xml` mein `aerolink_server_url` ke andar uska `https://` link likhein.
3. **Build > Generate Signed App Bundle or APK > APK** > keystore banayein ya chunein > **release**.
4. File yahan banegi: `app/release/app-release.apk`

Keystore aur uska password sambhal kar rakhein, aur GitHub par kabhi na dalein. Agli updates usi se sign hoti hain.
Link khali ho to release app sirf pehli screen dikhati hai; login nahi chalta.

## Website badalne ke baad

```powershell
powershell -ExecutionPolicy Bypass -File .\AeroLinkAndroid\sync-web-assets.ps1
```
