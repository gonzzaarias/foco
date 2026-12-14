$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$outputFiles = @(
  (Join-Path $PSScriptRoot '..\public\foco-app.ico'),
  (Join-Path $PSScriptRoot '..\public\favicon.ico')
)
$sizes = @(256, 128, 64, 48, 32, 24, 16)
$entries = [System.Collections.Generic.List[byte[]]]::new()

foreach ($size in $sizes) {
  $bitmap = [System.Drawing.Bitmap]::new($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
  $graphics.ScaleTransform($size / 256.0, $size / 256.0)
  $graphics.Clear([System.Drawing.Color]::Transparent)

  $deep = [System.Drawing.ColorTranslator]::FromHtml('#193d35')
  $mint = [System.Drawing.ColorTranslator]::FromHtml('#f5f2e9')
  $lime = [System.Drawing.ColorTranslator]::FromHtml('#b9e976')
  $coral = [System.Drawing.ColorTranslator]::FromHtml('#f47762')

  $tile = [System.Drawing.Drawing2D.GraphicsPath]::new()
  $tile.AddArc(10, 10, 116, 116, 180, 90)
  $tile.AddArc(130, 10, 116, 116, 270, 90)
  $tile.AddArc(130, 130, 116, 116, 0, 90)
  $tile.AddArc(10, 130, 116, 116, 90, 90)
  $tile.CloseFigure()
  $graphics.FillPath([System.Drawing.SolidBrush]::new($deep), $tile)

  $rayPen = [System.Drawing.Pen]::new($lime, 10)
  $rayPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $rayPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $graphics.DrawLine($rayPen, 128, 23, 128, 41)
  $graphics.DrawLine($rayPen, 61, 53, 74, 66)
  $graphics.DrawLine($rayPen, 195, 53, 182, 66)
  $graphics.DrawLine($rayPen, 29, 119, 47, 119)
  $graphics.DrawLine($rayPen, 209, 119, 227, 119)

  $bulb = [System.Drawing.Drawing2D.GraphicsPath]::new()
  $bulb.StartFigure()
  $bulb.AddBezier(128, 47, 86, 47, 57, 75, 57, 116)
  $bulb.AddBezier(57, 116, 57, 147, 73, 167, 92, 188)
  $bulb.AddBezier(92, 188, 101, 198, 105, 207, 106, 217)
  $bulb.AddLine(106, 217, 150, 217)
  $bulb.AddBezier(150, 217, 151, 207, 155, 198, 164, 188)
  $bulb.AddBezier(164, 188, 183, 167, 199, 147, 199, 116)
  $bulb.AddBezier(199, 116, 199, 75, 170, 47, 128, 47)
  $bulb.CloseFigure()
  $graphics.FillPath([System.Drawing.SolidBrush]::new($mint), $bulb)
  $bulbPen = [System.Drawing.Pen]::new($lime, 8)
  $bulbPen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  $graphics.DrawPath($bulbPen, $bulb)

  $basePen = [System.Drawing.Pen]::new($deep, 9)
  $basePen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $basePen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $graphics.DrawLine($basePen, 108, 222, 148, 222)
  $graphics.DrawLine($basePen, 113, 237, 143, 237)

  $shinePen = [System.Drawing.Pen]::new($coral, 10)
  $shinePen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $shinePen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $graphics.DrawArc($shinePen, 116, 70, 48, 48, 278, 82)
  $graphics.FillEllipse([System.Drawing.SolidBrush]::new($lime), 85, 75, 14, 14)

  $memory = [System.IO.MemoryStream]::new()
  $bitmap.Save($memory, [System.Drawing.Imaging.ImageFormat]::Png)
  $entries.Add($memory.ToArray())

  $shinePen.Dispose(); $basePen.Dispose(); $bulbPen.Dispose(); $rayPen.Dispose()
  $bulb.Dispose(); $tile.Dispose(); $graphics.Dispose(); $bitmap.Dispose(); $memory.Dispose()
}

$header = [System.IO.MemoryStream]::new()
$writer = [System.IO.BinaryWriter]::new($header)
$writer.Write([UInt16]0); $writer.Write([UInt16]1); $writer.Write([UInt16]$sizes.Count)
$offset = 6 + (16 * $sizes.Count)
for ($i = 0; $i -lt $sizes.Count; $i++) {
  $dimension = if ($sizes[$i] -eq 256) { [byte]0 } else { [byte]$sizes[$i] }
  $writer.Write($dimension); $writer.Write($dimension)
  $writer.Write([byte]0); $writer.Write([byte]0)
  $writer.Write([UInt16]1); $writer.Write([UInt16]32)
  $writer.Write([UInt32]$entries[$i].Length); $writer.Write([UInt32]$offset)
  $offset += $entries[$i].Length
}
foreach ($entry in $entries) { $writer.Write($entry) }
$writer.Flush()
foreach ($file in $outputFiles) { [System.IO.File]::WriteAllBytes([System.IO.Path]::GetFullPath($file), $header.ToArray()) }
$writer.Dispose(); $header.Dispose()
Write-Output "Icono Foco creado: $($outputFiles -join ', ')"
