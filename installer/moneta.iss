; The Moneta installer (Inno Setup 7). Build it with `task release VERSION=1.2.3`, which
; passes AppVersion and Exe. TestBuild makes "Moneta Test", which lives next to a real
; Moneta without touching it (see smoke.mjs).

#ifdef TestBuild
  #define AppName "Moneta Test"
  #define AppId "MonetaTest"
#else
  #define AppName "Moneta"
  ; Never change this: it is how an update finds the installed copy.
  #define AppId "{{7C1B5E0A-52B4-4C0E-9C57-2E0B8B0D6A41}"
#endif

[Setup]
AppId={#AppId}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher=Moneta
VersionInfoVersion={#AppVersion}
DefaultDirName={userpf}\{#AppName}
; For this Windows user only: no administrator password, now or for updates.
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
; As few questions as possible.
DisableWelcomePage=yes
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=yes
ShowLanguageDialog=auto
; We close the app ourselves (PrepareToInstall), so it can finish its work.
CloseApplications=no
RestartApplications=no
SetupIconFile=..\internal\desktop\moneta.ico
UninstallDisplayIcon={app}\moneta.exe
WizardStyle=modern
Compression=lzma2
SolidCompression=yes
OutputBaseFilename=Moneta-Setup-{#AppVersion}

[Languages]
Name: "en"; MessagesFile: "compiler:Default.isl"
; English first: it fills in the few texts the Latvian file does not have.
Name: "lv"; MessagesFile: "compiler:Default.isl,Latvian.isl"
Name: "ru"; MessagesFile: "compiler:Languages\Russian.isl"

[CustomMessages]
en.StartWithWindows=Start Moneta when I turn on the computer
lv.StartWithWindows=Palaist Moneta, kad ieslēdzu datoru
ru.StartWithWindows=Запускать Moneta при включении компьютера
en.CannotClose=Moneta is still open. Right-click its icon next to the clock, choose "Quit", and try again.
lv.CannotClose=Moneta joprojām ir atvērta. Noklikšķiniet ar peles labo pogu uz tās ikonas pie pulksteņa, izvēlieties "Iziet" un mēģiniet vēlreiz.
ru.CannotClose=Moneta ещё открыта. Нажмите правой кнопкой мыши на её значок рядом с часами, выберите «Выйти» и попробуйте ещё раз.
en.AlsoRemoveData=Moneta was removed. Your budget is still on this computer.%n%nDo you also want to delete your budget and all its backups? This cannot be undone.%n%nChoose "No" if you may use Moneta again.
lv.AlsoRemoveData=Moneta ir noņemta. Jūsu budžets joprojām ir šajā datorā.%n%nVai vēlaties dzēst arī budžetu un visas tā rezerves kopijas? To nevar atsaukt.%n%nIzvēlieties "Nē", ja varbūt vēl lietosiet Moneta.
ru.AlsoRemoveData=Moneta удалена. Ваш бюджет остался на этом компьютере.%n%nУдалить также бюджет и все его резервные копии? Отменить это будет нельзя.%n%nВыберите «Нет», если, возможно, ещё будете пользоваться Moneta.

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"
Name: "autostart"; Description: "{cm:StartWithWindows}"; Flags: unchecked

[Files]
Source: "{#Exe}"; DestDir: "{app}"; DestName: "moneta.exe"; Flags: ignoreversion
; The licenses of the libraries in the program, written by the build of the web app.
Source: "..\web\dist\licenses.txt"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{userprograms}\{#AppName}"; Filename: "{app}\moneta.exe"
Name: "{userdesktop}\{#AppName}"; Filename: "{app}\moneta.exe"; Tasks: desktopicon

[Registry]
; The same entry that Settings → General switches (internal/desktop/host_windows.go), so the two agree and the uninstaller removes it.
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "Moneta"; ValueData: """{app}\moneta.exe"" --background"; Flags: uninsdeletevalue; Tasks: autostart

[Run]
Filename: "{app}\moneta.exe"; Description: "{cm:LaunchProgram,{#AppName}}"; Flags: nowait postinstall skipifsilent
; An update from inside the app: its page is still open in the browser and waits.
Filename: "{app}\moneta.exe"; Parameters: "--background"; Flags: nowait; Check: StartedByApp

[UninstallRun]
Filename: "{app}\moneta.exe"; Parameters: "--quit"; RunOnceId: "quit"

[Code]
var
  Installed: Boolean;

function StartedByApp: Boolean;
begin
  Result := ExpandConstant('{param:restartapp|0}') = '1';
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Code: Integer;
begin
  Result := '';
  if FileExists(ExpandConstant('{app}\moneta.exe')) then
    if not Exec(ExpandConstant('{app}\moneta.exe'), '--quit', '', SW_HIDE, ewWaitUntilTerminated, Code) or (Code <> 0) then
      Result := CustomMessage('CannotClose');
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssPostInstall then
    Installed := True;
end;

{ An update that did not work must not leave people without the app. }
procedure DeinitializeSetup;
var
  Code: Integer;
  App: String;
begin
  if Installed or not StartedByApp then
    exit;
  App := ExpandConstant('{userpf}\{#AppName}\moneta.exe');
  if FileExists(App) then
    Exec(App, '--background', '', SW_HIDE, ewNoWait, Code);
end;

#ifndef TestBuild
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  Data: String;
begin
  Data := ExpandConstant('{localappdata}\Moneta');
  if (CurUninstallStep = usPostUninstall) and not UninstallSilent and DirExists(Data) then
    if MsgBox(CustomMessage('AlsoRemoveData'), mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES then
      DelTree(Data, True, True, True);
end;
#endif
