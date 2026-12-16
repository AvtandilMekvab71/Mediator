$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$build = Join-Path $PSScriptRoot 'work.local'
$output = Join-Path $PSScriptRoot 'output'
New-Item -ItemType Directory -Path $build, $output -Force | Out-Null
$logo = Join-Path $repo 'frontend/public/mediator-logo.jpeg'
$shots = Join-Path $repo 'showcase/work.local/shots'
$script:font = 'Arial'
$script:colors = @{ bg='090A0F'; card='12141D'; surface='1A1D2B'; text='F4F1FB'; muted='AAA8BD'; purple='B383FF'; deep='8951DB'; line='34313F'; emerald='6FDBB2'; amber='EDC071'; rose='F69EAE'; slate='B5BFCE' }
$script:records = [System.Collections.Generic.List[object]]::new()

function RGB([string]$hex) {
    $hex = $hex.TrimStart('#')
    return [Convert]::ToInt32($hex.Substring(0,2),16) + 256*[Convert]::ToInt32($hex.Substring(2,2),16) + 65536*[Convert]::ToInt32($hex.Substring(4,2),16)
}
function Paint-Text($shape, [string]$value, [double]$size=18, [string]$color='F4F1FB', [bool]$bold=$false, [bool]$isCell=$false) {
    if(-not $isCell) { $shape.TextFrame.AutoSize = 0; $shape.TextFrame.WordWrap = -1 }
    $shape.TextFrame.TextRange.Text = $value
    $shape.TextFrame.MarginLeft = 0; $shape.TextFrame.MarginRight = 0
    $shape.TextFrame.MarginTop = 0; $shape.TextFrame.MarginBottom = 0
    if(-not $isCell) { $shape.TextFrame.WordWrap = -1; $shape.TextFrame.AutoSize = 0 }
    $shape.TextFrame.VerticalAnchor = 1
    $range = $shape.TextFrame.TextRange
    $range.Font.Name = $script:font; $range.Font.Size = $size
    $range.Font.Color.RGB = RGB $color
    $range.Font.Bold = $(if ($bold) {-1} else {0})
    $range.ParagraphFormat.SpaceBefore = 0; $range.ParagraphFormat.SpaceAfter = 0
    $range.ParagraphFormat.Alignment = 1
}
function Text($owner, [string]$name, [string]$value, [double]$x, [double]$y, [double]$w, [double]$h, [double]$size=18, [string]$color='F4F1FB', [bool]$bold=$false) {
    if ($name -match '^(Title|Subtitle|Panel heading)' -and $value -match '\.$') { throw "Heading ends in a period: $value" }
    $shape = $owner.Shapes.AddTextbox(1,$x,$y,$w,$h)
    $shape.Name = $name
    Paint-Text $shape $value $size $color $bold
    # A new Office textbox can shrink on its first text assignment. Restore the planned geometry.
    $shape.Left=$x; $shape.Top=$y; $shape.Width=$w; $shape.Height=$h
    return $shape
}
function Box($owner, [string]$name, [double]$x,[double]$y,[double]$w,[double]$h,[string]$fill='12141D',[string]$line='') {
    $shape = $owner.Shapes.AddShape(1,$x,$y,$w,$h)
    $shape.Name = $name
    if ($fill) { $shape.Fill.Solid(); $shape.Fill.ForeColor.RGB = RGB $fill } else { $shape.Fill.Visible = 0 }
    if ($line) { $shape.Line.Visible=-1; $shape.Line.ForeColor.RGB=RGB $line; $shape.Line.Weight=1 } else {$shape.Line.Visible=0}
    return $shape
}
function Rule($owner,[double]$x,[double]$y,[double]$w,[string]$color='34313F') {
    $shape = $owner.Shapes.AddLine($x,$y,$x+$w,$y)
    $shape.Line.ForeColor.RGB=RGB $color; $shape.Line.Weight=.75
    return $shape
}
function Arrow($owner,[double]$x,[double]$y,[double]$w,[string]$color='B383FF') {
    $shape = $owner.Shapes.AddConnector(1,$x,$y,$x+$w,$y)
    $shape.Line.ForeColor.RGB=RGB $color; $shape.Line.Weight=2; $shape.Line.EndArrowheadStyle=3
    return $shape
}
function Picture($owner,[string]$path,[double]$x,[double]$y,[double]$w,[double]$h) {
    $shape = $owner.Shapes.AddPicture($path,0,-1,$x,$y,$w,$h)
    $shape.Name = 'Image: ' + [IO.Path]::GetFileName($path)
    return $shape
}
function Fit-Picture($owner,[string]$path,[double]$x,[double]$y,[double]$w,[double]$h) {
    $image = [System.Drawing.Image]::FromFile($path)
    try { $scale=[Math]::Min($w/$image.Width,$h/$image.Height); $pw=$image.Width*$scale; $ph=$image.Height*$scale }
    finally { $image.Dispose() }
    return Picture $owner $path ($x+($w-$pw)/2) ($y+($h-$ph)/2) $pw $ph
}
function Notes($slide,[string[]]$cues,[string[]]$sources) {
    $value = "Notes`r" + ($cues -join "`r") + "`r`r`rSources`r" + ($sources -join "`r")
    $shape=$slide.NotesPage.Shapes.Placeholders.Item(2)
    $shape.TextFrame.TextRange.Text=$value
    $range=$shape.TextFrame.TextRange
    $range.Font.Name=$script:font; $range.Font.Size=12
    $paragraphs=$range.Paragraphs()
    for($i=1;$i -le $paragraphs.Count;$i++) {
        $paragraph=$range.Paragraphs($i,1)
        $line=$paragraph.Text.Trim()
        if ($line -eq 'Notes' -or $line -eq 'Sources') { $paragraph.Font.Bold=-1; $paragraph.ParagraphFormat.Bullet.Visible=0 }
        elseif ($line) { $paragraph.Font.Bold=0; $paragraph.ParagraphFormat.Bullet.Visible=-1; $paragraph.ParagraphFormat.Bullet.Character=8226; $paragraph.ParagraphFormat.Bullet.RelativeSize=1.1 }
        else { $paragraph.ParagraphFormat.Bullet.Visible=0 }
    }
}
function New-Body([string]$title,[string]$subtitle) {
    $slide=$script:deck.Slides.AddSlide($script:deck.Slides.Count+1,$script:bodyLayout)
    Paint-Text $slide.Shapes.Title $title 32 $script:colors.text $true
    foreach($placeholder in $slide.Shapes.Placeholders) { if($placeholder.PlaceholderFormat.Type -eq 4) {Paint-Text $placeholder $subtitle 17 $script:colors.muted} }
    $slide.SlideShowTransition.EntryEffect=3849
    $slide.SlideShowTransition.Duration=.35
    $slide.SlideShowTransition.AdvanceOnClick=-1
    $slide.SlideShowTransition.AdvanceOnTime=0
    return $slide
}

Add-Type -AssemblyName System.Drawing
$app=$null; $script:deck=$null
try {
    $app=New-Object -ComObject PowerPoint.Application
    $app.DisplayAlerts=1
    $script:deck=$app.Presentations.Add(0)
    $deck.PageSetup.SlideWidth=960; $deck.PageSetup.SlideHeight=540
    $master=$deck.SlideMaster
    $master.Background.Fill.Solid(); $master.Background.Fill.ForeColor.RGB=RGB $colors.bg
    for($kind=1;$kind -le 3;$kind++) { for($level=1;$level -le 5;$level++) { $master.TextStyles.Item($kind).Levels.Item($level).Font.Name=$font } }
    $master.HeadersFooters.DateAndTime.Visible=0; $master.HeadersFooters.Footer.Visible=0; $master.HeadersFooters.SlideNumber.Visible=0
    [void](Picture $master $logo 48 489 35 35)
    [void](Text $master 'Footer brand' 'Mediator' 91 500 110 18 10 $colors.muted)
    [void](Text $master 'Footer status' 'Local prototype / Test ETH only' 573 500 280 18 10 $colors.muted)
    $number=Text $master 'Page number' '' 869 500 34 18 10 $colors.muted
    [void]$number.TextFrame.TextRange.InsertSlideNumber()
    $number.TextFrame.TextRange.ParagraphFormat.Alignment=3
    [void](Rule $master 58 483 844 $colors.line)

    $script:bodyLayout=$master.CustomLayouts.Add($master.CustomLayouts.Count+1)
    $bodyLayout.Name='Mediator body'
    for($i=$bodyLayout.Shapes.Count;$i -ge 1;$i--) { $bodyLayout.Shapes.Item($i).Delete() }
    $slot=$bodyLayout.Shapes.AddPlaceholder(1,58,46,844,48)
    $slot.Name='Title'; Paint-Text $slot '' 32 $colors.text $true
    $slot=$bodyLayout.Shapes.AddPlaceholder(4,58,106,844,50)
    $slot.Name='Subtitle'; Paint-Text $slot '' 17 $colors.muted
    $coverLayout=$master.CustomLayouts.Add($master.CustomLayouts.Count+1)
    $coverLayout.Name='Mediator cover'
    for($i=$coverLayout.Shapes.Count;$i -ge 1;$i--) { $coverLayout.Shapes.Item($i).Delete() }

    # 1. The supplied logo occupies the complete right-hand artwork field.
    $s=$deck.Slides.AddSlide(1,$coverLayout); $s.DisplayMasterShapes=0
    $s.FollowMasterBackground=0; $s.Background.Fill.Solid(); $s.Background.Fill.ForeColor.RGB=RGB '000000'
    [void](Picture $s $logo 420 0 540 540)
    [void](Text $s 'Cover status' 'LOCAL PROTOTYPE' 58 67 350 23 12 $colors.muted)
    [void](Text $s 'Title' 'Mediator' 58 142 445 76 54 $colors.text $true)
    [void](Text $s 'Subtitle' "An escrow safe for`rsmall online deals" 61 230 440 86 27 $colors.text)
    [void](Text $s 'Cover tagline' "A clearer path from`ragreement to payment" 61 365 410 62 21 $colors.purple)
    $date=Text $s 'Cover date' 'December 2026' 61 479 300 22 12 $colors.muted
    $date.TextFrame.TextRange.Font.Italic=-1
    Notes $s @('Introduce a small online purchase arranged through a chat. Ask what gives either party confidence before delivery and payment.','This is a working local prototype. Every ETH amount shown comes from a disposable Hardhat chain.') @('Project brief and README.md: product and current status.','User-supplied Mediator Logo.jpeg, reused from frontend/public/mediator-logo.jpeg.')

    # 2. Show the two parties' concerns without inventing market statistics.
    $s=New-Body 'Online deals start with a trust gap' 'Buyers and sellers agree in chat, then face an uneven exchange'
    [void](Text $s 'Scenario label' 'A SALE ARRANGED THROUGH MESSAGES' 58 178 425 22 11.5 $colors.muted)
    [void](Box $s 'Buyer message' 58 224 394 74 $colors.card)
    [void](Text $s 'Buyer question' 'Can I trust this seller?' 80 245 350 37 23 $colors.text)
    [void](Box $s 'Seller message' 96 318 394 74 $colors.surface)
    [void](Text $s 'Seller question' 'Will I get paid after delivery?' 116 341 354 35 21 $colors.purple)
    [void](Text $s 'Panel heading: Buyer risk' 'Buyer risk' 554 188 335 32 23 $colors.text $true)
    [void](Rule $s 554 227 348 $colors.line)
    [void](Text $s 'Buyer risk detail' 'Payment leaves before the order arrives.' 554 242 344 62 20 $colors.muted)
    [void](Text $s 'Panel heading: Seller risk' 'Seller risk' 554 323 335 32 23 $colors.text $true)
    [void](Rule $s 554 362 348 $colors.line)
    [void](Text $s 'Seller risk detail' 'Delivery happens before payment feels certain.' 554 377 344 65 20 $colors.muted)
    Notes $s @('Use the Facebook shop or Messenger sale from the project brief as an example. These are product problem statements, not measured market research.','The core design question is how the parties can agree on the payment process before one of them takes the first risk.') @('AGENTS.md: product definition.','README.md: introduction and deal walkthrough.')

    # 3. Native shapes and connectors keep the escrow mechanism editable.
    $s=New-Body 'One deal, shared rules, a held payment' 'The contract holds the buyer''s funds until a valid settlement action'
    $buyer=Box $s 'Buyer node' 58 217 220 105 $colors.card
    $escrow=Box $s 'Escrow node' 370 217 220 105 '21172F' $colors.deep
    $seller=Box $s 'Seller node' 682 217 220 105 $colors.card
    [void](Text $s 'Buyer node label' 'Buyer' 84 244 168 34 26 $colors.text $true)
    [void](Text $s 'Escrow node label' 'Escrow contract' 391 248 180 31 23 $colors.purple $true)
    [void](Text $s 'Seller node label' 'Seller' 706 244 172 34 26 $colors.text $true)
    [void](Arrow $s 286 269 76); [void](Arrow $s 598 269 76)
    [void](Text $s 'Funding connector label' 'Fund' 292 229 64 23 13 $colors.muted)
    [void](Text $s 'Release connector label' 'Release' 598 229 80 23 13 $colors.muted)
    [void](Text $s 'Funding description' 'Create the agreement and lock the payment together.' 58 353 228 86 19 $colors.muted)
    [void](Text $s 'Escrow description' 'Use fixed deadlines and explicit settlement rules.' 370 353 228 86 19 $colors.muted)
    [void](Text $s 'Seller description' 'Receive payment after confirmation or an eligible release.' 682 353 220 86 19 $colors.muted)
    Notes $s @('Creation and funding are one payable transaction. The prototype has no separate unfunded Created state.','The payment is the deal amount. The current contract does not charge a platform fee.','The buyer, seller, description and deadlines stay fixed after creation.') @('contracts/Escrow.sol: createDeal, confirmReceipt, release, resolveDispute.','docs/SPEC.md: roles, state transitions and deadlines.')

    # 4. Three actual interface states, each shown once at a legible size.
    $s=New-Body 'The complete deal flow works locally' 'The interface makes the next action and the payment state visible'
    $xs=@(58,365,672); $labels=@('01  Create & fund','02  Mark delivered','03  Confirm receipt'); $files=@('funded.png','delivered.png','completed.png')
    for($i=0;$i -lt 3;$i++) { [void](Text $s ('Panel heading: '+$labels[$i]) $labels[$i] $xs[$i] 166 230 29 18 $colors.text $true); [void](Fit-Picture $s (Join-Path $shots $files[$i]) $xs[$i] 205 230 245) }
    [void](Arrow $s 304 330 43); [void](Arrow $s 610 330 43)
    [void](Text $s 'Product qualification' 'Actual local demo captures. Built-in accounts and worthless test ETH.' 58 454 844 22 12 $colors.muted)
    Notes $s @('Walk through the same ceramic coffee set deal on each screen. Funded holds the payment, Delivered opens the buyer confirmation window, and Completed means the seller has been paid.','Screenshots are real captures from the local demo. They are not public testnet transactions.','The 82-second narrated showcase is available separately at showcase/output/Mediator_Showcase_1080p.mp4.') @('showcase/work.local/shots/funded.png, delivered.png and completed.png.','showcase/work.local/snapshots.json: normal deal lifecycle.','frontend/src/App.tsx and frontend/src/lib/demo.ts.')

    # 5. A native PowerPoint table makes exact rules easy to change.
    $s=New-Body 'Fallback paths cover missed deadlines and disputes' 'The eligible caller triggers every refund or payout'
    $tableShape=$s.Shapes.AddTable(4,3,58,172,844,262)
    $tableShape.Name='Editable settlement rules'
    $table=$tableShape.Table
    $table.Columns.Item(1).Width=348; $table.Columns.Item(2).Width=136; $table.Columns.Item(3).Width=360
    $table.Rows.Item(1).Height=43
    for($r=2;$r -le 4;$r++) {$table.Rows.Item($r).Height=73}
    $cells=@(@('Trigger','Who acts','Outcome'),@("Delivery deadline passes`rwithout reported delivery",'Buyer','Full refund to the buyer'),@("Confirmation deadline passes`rafter an undisputed delivery",'Anyone','Full payment to the seller'),@("Buyer disputes a delivered deal`rbefore confirmation expires",'Arbiter',"Full payment to the seller`ror full refund to the buyer"))
    for($r=1;$r -le 4;$r++) {for($c=1;$c -le 3;$c++) {
        $cell=$table.Cell($r,$c).Shape
        $cell.Fill.Solid(); $cell.Fill.ForeColor.RGB=RGB $(if($r -eq 1){$colors.surface}else{$colors.card})
        Paint-Text $cell $cells[$r-1][$c-1] $(if($r -eq 1){17}else{16.5}) $(if($r -eq 1){$colors.text}else{$colors.muted}) ($r -eq 1) $true
        $cell.TextFrame.MarginLeft=14; $cell.TextFrame.MarginRight=10; $cell.TextFrame.MarginTop=12; $cell.TextFrame.MarginBottom=8
        for($edge=1;$edge -le 4;$edge++) {$table.Cell($r,$c).Borders.Item($edge).ForeColor.RGB=RGB $colors.line; $table.Cell($r,$c).Borders.Item($edge).Weight=.5}
    }}
    [void](Text $s 'Settlement footnote' 'Passing time alone never sends money. Someone must submit the eligible action.' 58 451 844 26 13 $colors.muted)
    Notes $s @('The seller must mark delivery strictly before the delivery deadline. The buyer can claim a missed-delivery refund at or after that boundary.','Confirmation and dispute are available strictly before the confirmation deadline. Public release starts at or after that boundary.','A disputed deal cannot take the ordinary release path. Only the fixed arbiter can settle it, with no split payment or timeout in this prototype.') @('docs/SPEC.md: states and transitions, two deadlines.','contracts/Escrow.sol: claimRefund, openDispute, release and resolveDispute.')

    # 6. Report engineering evidence without presenting it as customer traction.
    $s=New-Body 'The MVP has tested settlement logic' 'Automated checks and a full local walkthrough support the current prototype'
    $metricX=@(58,357,656); $metrics=@('108','22','5'); $metricLabels=@('Contract tests passed','Frontend tests passed','Payout routes exercised')
    for($i=0;$i -lt 3;$i++) { [void](Text $s ('Evidence metric '+$i) $metrics[$i] $metricX[$i] 180 245 75 58 $colors.purple $true); [void](Text $s ('Evidence label '+$i) $metricLabels[$i] $metricX[$i] 264 245 49 18 $colors.text); [void](Rule $s $metricX[$i] 327 245 $colors.line) }
    [void](Text $s 'Panel heading: Contract checks' 'Contract checks' 58 350 385 28 20 $colors.text $true)
    [void](Text $s 'Contract checks detail' 'Permissions, deadline boundaries, accounting and repeat-payment prevention.' 58 389 385 65 18 $colors.muted)
    [void](Text $s 'Panel heading: Demo proof' 'Demo proof' 515 350 387 28 20 $colors.text $true)
    [void](Text $s 'Demo proof detail' 'Shared UI helpers, visible balances, time travel and wrong-chain guards.' 515 389 387 65 18 $colors.muted)
    Notes $s @('These are engineering validation results, not user or revenue metrics. The existing suites passed during the MVP and UI verification work in this session.','Five payout routes means buyer confirmation, public deadline release, missed-delivery refund, arbiter payment to seller, and arbiter refund to buyer.','Automated tests do not replace an independent security audit.') @('docs/TESTING.md: contract suite coverage and 108 passing tests.','frontend/test/escrow.test.mjs: 22 existing frontend checks.','frontend/scripts/verify-demo.mjs: five payout routes, balances, custom errors and chain guards.','Verified command results from this project session: npm test in contracts and frontend, plus npm run demo:verify.')

    # 7. Proposed market entry and pricing are clearly labelled as hypotheses.
    $s=New-Body 'Start with small deals arranged in chat' 'Proposed starting point: independent social sellers and their buyers'
    [void](Text $s 'Panel heading: Initial users' 'Initial users' 58 182 390 34 24 $colors.text $true)
    [void](Rule $s 58 228 390 $colors.line)
    [void](Text $s 'Initial users detail' "Small online shops coordinating a sale through messages.`r`rBuyers who want clear payment and delivery terms." 58 245 390 167 20 $colors.muted)
    [void](Text $s 'Panel heading: First validation' 'First validation' 512 182 390 34 24 $colors.text $true)
    [void](Rule $s 512 228 390 $colors.line)
    [void](Text $s 'First validation detail' "Observe both parties completing a test deal.`r`rTest whether the deadline, dispute and fee rules feel fair." 512 245 390 167 20 $colors.muted)
    [void](Text $s 'Model hypothesis' 'Pricing hypothesis: a transparent fee per completed deal' 58 421 844 27 18 $colors.purple $true)
    [void](Text $s 'Model qualification' 'Proposed only. The prototype has no platform fee, validated pricing or claimed revenue.' 58 452 844 23 12 $colors.muted)
    Notes $s @('The first use case follows the original Facebook shop or Messenger sale brief. No merchant acquisition, customer count, retention or market size has been measured for this deck.','The pilot and fee are proposals for validation. The current contract releases the entire deal amount without a platform fee.','Ask prospective users what would stop them from using the workflow, especially around dispute decisions and deadlines.') @('AGENTS.md: product and example sale.','README.md: product scope.','contracts/Escrow.sol: full-amount payout routes.','Pilot approach and pricing model: proposals authored for this pitch, not implemented features or validated business facts.')

    # 8. State known limitations without promising fraud prevention or custody safety.
    $s=New-Body 'Known limits shape the next build' 'The current prototype demonstrates a workflow and still needs independent review'
    $riskY=@(183,276,369)
    $riskLabels=@('Single arbiter','Physical delivery','Local prototype')
    $riskCopy=@('An unresolved dispute can keep funds locked indefinitely.','Delivery needs evidence outside the contract.','Public deployment, wallet connection and a security audit are still ahead.')
    for($i=0;$i -lt 3;$i++) {
        [void](Text $s ('Risk index '+$i) ('0'+($i+1)) 58 $riskY[$i] 52 35 23 $colors.rose $true)
        [void](Text $s ('Panel heading: '+$riskLabels[$i]) $riskLabels[$i] 130 $riskY[$i] 250 37 23 $colors.text $true)
        [void](Text $s ('Risk detail '+$i) $riskCopy[$i] 412 $riskY[$i] 490 68 20 $colors.muted)
        if($i -lt 2) {[void](Rule $s 130 ($riskY[$i]+73) 772 $colors.line)}
    }
    Notes $s @('The contract cannot verify physical goods. A party reporting delivery does not prove delivery happened.','The arbiter is immutable and common to every deal. If that account never resolves a dispute, the current implementation has no timeout fallback.','Keep this presentation within local and future testnet use. Do not present the prototype as audited or ready to hold real funds.') @('README.md: security and limitations.','docs/SPEC.md: known limitations and arbiter role.','contracts/Escrow.sol: immutable arbiter and resolveDispute.')

    # 9. Milestones carry status rather than invented dates or commitments.
    $s=New-Body 'Move from local proof to a Sepolia pilot' 'Sequence the next steps around usability, testing and dispute handling'
    [void](Rule $s 111 227 707 $colors.line)
    $rx=@(58,276,494,712)
    $rTitle=@('Working local MVP','Sepolia + wallet','Pilot feedback','Dispute safeguards')
    $rStatus=@('COMPLETE','PLANNED','PROPOSED','PLANNED')
    $rCopy=@("Local chain`rAll deal actions`rDemo interface", "Testnet deployment`rWallet signing`rTransaction UX", "Guided test deals`rObserve both roles`rValidate fee expectations", "Inactive-arbiter fallback`rEvidence process`rExplore a jury")
    for($i=0;$i -lt 4;$i++) {
        $dot=$s.Shapes.AddShape(9,($rx[$i]+76),215,24,24); $dot.Fill.Solid(); $dot.Fill.ForeColor.RGB=RGB $(if($i -eq 0){$colors.emerald}else{$colors.deep}); $dot.Line.Visible=0
        [void](Text $s ('Roadmap status '+$i) $rStatus[$i] $rx[$i] 179 188 22 11.5 $(if($i -eq 0){$colors.emerald}else{$colors.muted}))
        [void](Text $s ('Panel heading: '+$rTitle[$i]) $rTitle[$i] $rx[$i] 260 188 58 20 $colors.text $true)
        [void](Text $s ('Roadmap detail '+$i) $rCopy[$i] $rx[$i] 326 188 102 17.5 $colors.muted)
    }
    [void](Text $s 'Later exploration' 'Later exploration: stablecoin payments and deadline notifications' 58 450 844 24 14 $colors.muted)
    Notes $s @('Only the local MVP is complete. The deck makes no commitment to release dates.','Sepolia is testnet-only work planned after the local demo. Wallet connection has not been implemented in the current app.','The proposed pilot tests comprehension and usability. Dispute timeout or jury design needs further work and independent review.','Stablecoins and notifications remain later roadmap ideas.') @('README.md: current status and later milestones.','docs/SPEC.md: roadmap.','Pilot sequencing: proposed for this pitch.')

    # 10. A concrete request, with no invented funding round or team credentials.
    $s=$deck.Slides.AddSlide($deck.Slides.Count+1,$coverLayout); $s.DisplayMasterShapes=0
    $s.FollowMasterBackground=0; $s.Background.Fill.Solid(); $s.Background.Fill.ForeColor.RGB=RGB '000000'
    [void](Picture $s $logo 420 0 540 540)
    [void](Text $s 'Title' 'Help shape the next pilot' 58 87 730 60 34 $colors.text $true)
    [void](Text $s 'Closing ask' "We are looking for pilot testers`rand technical feedback" 58 178 480 89 25 $colors.purple $true)
    [void](Text $s 'Closing detail' "Try the local demo.`rChallenge the dispute rules.`rHelp prepare a safer testnet workflow." 61 294 452 105 21 $colors.muted)
    [void](Text $s 'Closing tagline' "Mediator`rA clearer path from agreement to payment" 61 442 462 54 17 $colors.text)
    Notes $s @('Invite potential testers and technical reviewers to try the existing local demo and give feedback. This is a proposed next-step request, not a claim that a pilot is already recruiting or running.','Ask which deadline and dispute conditions users would need before taking part in a future Sepolia testnet pilot.','Do not imply a fundraising amount, team history, traction or launch date that has not been supplied.') @('Project scope and current status: README.md.','User-provided brand assets and showcase narrative.','Pilot tester and technical feedback request: proposed for this pitch.')

    # Validate text geometry before exporting. A single family makes the file portable.
    $issues=[System.Collections.Generic.List[object]]::new()
    foreach($slide in $deck.Slides) {
        foreach($shape in $slide.Shapes) {
            if($shape.HasTextFrame -eq -1 -and $shape.TextFrame.HasText -eq -1) {
                $r=$shape.TextFrame.TextRange
                $records.Add([pscustomobject]@{slide=$slide.SlideIndex;name=$shape.Name;text=$r.Text;font=$r.Font.Name;size=$r.Font.Size;left=$shape.Left;top=$shape.Top;width=$shape.Width;height=$shape.Height;boundHeight=$r.BoundHeight})
                if($r.BoundHeight -gt $shape.Height+2) {$issues.Add([pscustomobject]@{slide=$slide.SlideIndex;name=$shape.Name;kind='Text overflow';height=$shape.Height;bound=$r.BoundHeight})}
            }
            if($shape.Left -lt -1 -or $shape.Top -lt -1 -or $shape.Left+$shape.Width -gt 961 -or $shape.Top+$shape.Height -gt 541) {$issues.Add([pscustomobject]@{slide=$slide.SlideIndex;name=$shape.Name;kind='Off canvas'})}
        }
    }
    $records | ConvertTo-Json -Depth 5 | Set-Content (Join-Path $build 'text-inventory.json') -Encoding utf8
    ConvertTo-Json -InputObject @($issues.ToArray()) -Depth 5 | Set-Content (Join-Path $build 'geometry-review.json') -Encoding utf8
    $candidate=Join-Path $build 'Mediator_Pitch_Deck.draft.pptx'
    $deck.SaveAs($candidate,24)
    for($i=1;$i -le $deck.Slides.Count;$i++) {$deck.Slides.Item($i).Export((Join-Path $build ('slide-{0:d2}.png' -f $i)),'PNG',1920,1080)}
    Write-Output ('Created '+$deck.Slides.Count+' editable slides at '+$candidate)
    if($issues.Count -gt 0) {Write-Output ($issues | ConvertTo-Json -Depth 5); throw 'Fix the reported layout issues before final delivery.'}
    $deck.Close(); $script:deck=$null
    # Reopen the saved package in PowerPoint to confirm it is a usable presentation.
    $reopened=$app.Presentations.Open($candidate,-1,0,0)
    if($reopened.Slides.Count -ne 10) {throw 'Saved deck slide count is incorrect.'}
    for($i=1;$i -le 10;$i++) {if($reopened.Slides.Item($i).NotesPage.Shapes.Placeholders.Item(2).TextFrame.TextRange.Text -notmatch 'Sources') {throw "Slide $i is missing notes."}}
    $reopened.Close()
    Copy-Item -LiteralPath $candidate -Destination (Join-Path $output 'Mediator_Pitch_Deck.pptx') -Force
    Write-Output ('Final deck: '+(Join-Path $output 'Mediator_Pitch_Deck.pptx'))
} finally {
    if($null -ne $script:deck) {try{$deck.Close()}catch{}}
    if($null -ne $app) {if($app.Presentations.Count -eq 0){$app.Quit()}; [void][Runtime.InteropServices.Marshal]::ReleaseComObject($app)}
}
