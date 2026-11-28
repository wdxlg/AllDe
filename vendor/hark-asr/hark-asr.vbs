Set sh = CreateObject("WScript.Shell")
Set fs = CreateObject("Scripting.FileSystemObject")
sh.Run """" & fs.GetParentFolderName(WScript.ScriptFullName) & "\start-asr.cmd""", 0, False
