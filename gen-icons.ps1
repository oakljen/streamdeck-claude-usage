Add-Type -AssemblyName System.Drawing

function New-Icon($path, $size, $bg, $text, $fontSize) {
    $bmp = New-Object System.Drawing.Bitmap($size, $size)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = 'AntiAlias'
    $g.TextRenderingHint = 'AntiAlias'
    $g.Clear($bg)
    if ($text) {
        $font = New-Object System.Drawing.Font("Segoe UI", $fontSize, [System.Drawing.FontStyle]::Bold)
        $brush = [System.Drawing.Brushes]::White
        $fmt = New-Object System.Drawing.StringFormat
        $fmt.Alignment = 'Center'
        $fmt.LineAlignment = 'Center'
        $rect = New-Object System.Drawing.RectangleF(0, 0, $size, $size)
        $g.DrawString($text, $font, $brush, $rect, $fmt)
    }
    $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose()
    $bmp.Dispose()
}

$root = "C:\Users\User\Documents\Dev\streamdeck-claude-usage\com.oakley.claudeusage.sdPlugin"
$bg = [System.Drawing.Color]::FromArgb(255, 30, 30, 46)

New-Icon "$root\imgs\plugin\category-icon.png" 28 $bg "C" 16
New-Icon "$root\imgs\plugin\category-icon@2x.png" 56 $bg "C" 32
New-Icon "$root\imgs\plugin\marketplace.png" 72 $bg "C" 40
New-Icon "$root\imgs\plugin\marketplace@2x.png" 144 $bg "C" 80
New-Icon "$root\imgs\actions\usage\icon.png" 20 $bg "C" 12
New-Icon "$root\imgs\actions\usage\icon@2x.png" 40 $bg "C" 24
New-Icon "$root\imgs\actions\usage\key.png" 72 $bg "" 0
New-Icon "$root\imgs\actions\usage\key@2x.png" 144 $bg "" 0

Write-Output "Icons generated."
