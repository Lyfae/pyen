; Pyen was called Lumina up to 0.6.1. The installer finds earlier versions by product
; name, so without this an update would leave Lumina installed beside Pyen. Both use the
; same data folder (com.lyfae.lumina), and Lumina's uninstaller offers to delete it.

Var LuminaDir
Var LuminaAutostart

!macro NSIS_HOOK_PREINSTALL
  ReadRegStr $LuminaDir HKCU "${WINDOWSUNINSTKEY}\Lumina" "InstallLocation"
  ReadRegStr $0 HKCU "${WINDOWSUNINSTKEY}\Lumina" "Publisher"
  ${If} $LuminaDir != ""
  ${AndIf} $0 == "${MANUFACTURER}"
    ; The value is stored in quotes.
    StrCpy $LuminaDir $LuminaDir -1 1
    ${If} ${FileExists} "$LuminaDir\uninstall.exe"
      ; Asks first when Lumina is running, unless the install is silent.
      !insertmacro CheckIfAppIsRunning "$LuminaDir\Lumina.exe" "Lumina"
      ; The uninstaller removes the sign-in entry, so note whether there was one.
      ReadRegStr $LuminaAutostart HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Lumina"
      ; Without /DELETEAPPDATA it keeps the library and settings. `_?=` makes it run in
      ; place so that ExecWait waits for it; it then cannot delete itself.
      ClearErrors
      ExecWait '"$LuminaDir\uninstall.exe" /S _?=$LuminaDir' $0
      ${If} ${Errors}
      ${OrIf} $0 <> 0
        StrCpy $LuminaAutostart ""
        DetailPrint "Lumina could not be removed. You can uninstall it in Settings > Apps."
      ${Else}
        Delete "$LuminaDir\uninstall.exe"
        RMDir "$LuminaDir"
      ${EndIf}
    ${EndIf}
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ${If} $LuminaAutostart != ""
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${PRODUCTNAME}" '"$INSTDIR\${MAINBINARYNAME}.exe" --autostart'
  ${EndIf}
!macroend
