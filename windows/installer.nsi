Unicode true
!include "MUI2.nsh"
!include "x64.nsh"
!include "LogicLib.nsh"

!define APP "Shorekeeper Pet"
!define REGKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\ShorekeeperPet"
Name "${APP}"
OutFile "${OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\${APP}"
InstallDirRegKey HKCU "${REGKEY}" "InstallLocation"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "Shorekeeper Pet"

!define MUI_ABORTWARNING
!define MUI_DIRECTORYPAGE_TEXT_TOP "Pilih folder untuk aplikasi. Saat pertama membuka Shorekeeper Pet, pilih folder proyek lama untuk mengimpor model, shading, dan suara."
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE checkDirectory
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP}.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Buka Shorekeeper Pet dan kelola aset"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Indonesian"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "Aplikasi ini memerlukan Windows 64 bit."
    Abort
  ${EndIf}
FunctionEnd

Function checkDirectory
  ReadRegStr $0 HKCU "${REGKEY}" "InstallLocation"
  StrCmp "$INSTDIR" "$0" ok
  FindFirst $0 $1 "$INSTDIR\*"
  loop:
    StrCmp $1 "" empty
    StrCmp $1 "." next
    StrCmp $1 ".." next
    FindClose $0
    MessageBox MB_ICONEXCLAMATION "Pilih folder kosong untuk aplikasi. Folder aset dipilih saat aplikasi dibuka." /SD IDOK
    Abort
  next:
    FindNext $0 $1
    Goto loop
  empty:
    FindClose $0
  ok:
FunctionEnd

Section "Shorekeeper Pet"
  Call checkDirectory
  SetOutPath "$INSTDIR"
  File /r "${WORKDIR}/app/*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\${APP}.lnk" "$INSTDIR\${APP}.exe"
  CreateShortcut "$DESKTOP\${APP}.lnk" "$INSTDIR\${APP}.exe"
  WriteRegStr HKCU "${REGKEY}" "DisplayName" "${APP}"
  WriteRegStr HKCU "${REGKEY}" "DisplayVersion" "2.0.0"
  WriteRegStr HKCU "${REGKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${REGKEY}" "DisplayIcon" "$INSTDIR\${APP}.exe"
  WriteRegStr HKCU "${REGKEY}" "UninstallString" '$\"$INSTDIR\Uninstall.exe$\"'
  WriteRegDWORD HKCU "${REGKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${REGKEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  ReadRegStr $0 HKCU "${REGKEY}" "InstallLocation"
  StrCmp "$INSTDIR" "$0" 0 files
  Delete "$SMPROGRAMS\${APP}.lnk"
  Delete "$DESKTOP\${APP}.lnk"
  DeleteRegKey HKCU "${REGKEY}"
  files:
  !include "${WORKDIR}/remove.nsh"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
