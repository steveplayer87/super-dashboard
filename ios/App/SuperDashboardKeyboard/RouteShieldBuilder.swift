import UIKit
import CoreText

enum RouteShieldKind: String, CaseIterable {
    case freeway      // 指1 國道（梅花形）
    case provincial   // 指2 省道（藍盾）
    case expressway   // 指2.1 快速公路省道（紅盾藍邊）
    case county       // 指3 市、縣道（白底黑框）

    var shortTitle: String {
        switch self {
        case .freeway: return "國道"
        case .provincial: return "省道"
        case .expressway: return "快道"
        case .county: return "市縣"
        }
    }

    var defaultNumber: String {
        switch self {
        case .freeway: return "1"
        case .provincial: return "1"
        case .expressway: return "61"
        case .county: return "110"
        }
    }

    var maxDigits: Int {
        switch self {
        case .freeway: return 2
        case .provincial: return 2
        case .expressway: return 2
        case .county: return 3
        }
    }

    func displayLabel(number: String, branch: String) -> String {
        let num = number.isEmpty ? defaultNumber : number
        switch self {
        case .freeway: return "國道\(num)\(branch)號"
        case .provincial: return "台\(num)\(branch)線"
        case .expressway: return "台\(num)\(branch)線快速公路"
        case .county: return "市縣道\(num)\(branch)"
        }
    }
}

final class RouteShieldRenderer {
    static let shared = RouteShieldRenderer()

    private var highwayFontName: String?

    private init() {
        registerBundledFont()
    }

    private func registerBundledFont() {
        let url = Bundle.main.url(forResource: "RG2014D", withExtension: "ttf", subdirectory: "TrafficSigns")
            ?? Bundle.main.url(forResource: "RG2014D", withExtension: "ttf")
        guard let url else { return }
        CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
        if let descriptors = CTFontManagerCreateFontDescriptorsFromURL(url as CFURL) as? [CTFontDescriptor],
           let first = descriptors.first,
           let name = CTFontDescriptorCopyAttribute(first, kCTFontNameAttribute) as? String {
            highwayFontName = name
        }
    }

    private func highwayFont(size: CGFloat) -> UIFont {
        if let name = highwayFontName, let font = UIFont(name: name, size: size) {
            return font
        }
        return .monospacedDigitSystemFont(ofSize: size, weight: .bold)
    }

    private func branchFont(size: CGFloat) -> UIFont {
        UIFont(name: "PingFangTC-Semibold", size: size) ?? .systemFont(ofSize: size, weight: .bold)
    }

    // Exact official vector paths from Wikimedia Commons Taiwan (ROC) road sign G1 / G2 / G2.1 SVGs
    private static let freewayWhiteD = "m76.9 373.6c-19.9 78.8 28.6 158.3 106.9 177.7 38.5 9.2 78.8 3.3 112.7-18.1 68.8 43.1 159.1 21.9 201.4-46.9 21.4-33.9 28.1-74.2 18.1-112.7 62.2-51.8 70.1-144.6 17.9-206.3-25.3-30.4-62.5-49-101.5-51.8-30.6-74.7-116-111.2-191-80.8-36.5 15.3-65.5 44.4-80.8 80.8-80.9 6.1-141.3 75.7-135.2 156.6 2.6 39.8 21.2 76.2 51.5 101.5z"

    private static let freewayGreenRingD = "m161.7 119.2c10-75 78.9-127.7 154-117.7 61.2 8.2 109.4 56.4 117.6 117.7 74.5-13.7 145.9 35.6 159.5 110.1 11.1 60.8-19.8 121.5-75.5 148.2 35.9 66.6 11.1 149.7-55.5 185.7-54.3 29.4-121.7 18.7-164.3-26-52.2 54.8-138.9 56.9-193.7 4.7-44.8-42.7-55.4-110-26.1-164.4-68.2-32.7-97-114.5-64.3-182.8 26.7-55.7 87.5-86.7 148.3-75.5zm-18.7 28.5c-58.7-3.4-109 41.5-112.3 100.2-3.3 58.7 41.5 109 100.2 112.3-14.2 11.7-25.2 26.8-31.8 43.9-21.3 54.8 5.8 116.5 60.6 137.8 54.8 21.3 116.5-5.9 137.8-60.6 6.7 17.1 17.6 32.2 31.8 43.8 45.6 37.2 112.6 30.4 149.8-15.1 37.2-45.5 30.5-112.6-15-149.8 18.3-1 36.1-6.8 51.5-16.7 49.4-31.8 63.8-97.7 32-147.1-31.8-49.5-97.7-63.8-147.2-32 4.7-17.7 4.7-36.4 0-54.2-14.9-56.8-73.1-90.8-130-75.8-56.8 15-90.8 73.2-75.8 130-15.5-9.9-33.2-15.7-51.6-16.7z"

    private static let shieldOuterWhiteD = "m62.1 389.9c-130-276.6-56-381 220.6-388.9 276.7-7 387 120.1 180.2 466.7-20.7 31.6-43.3 62-86.7 99.5-27.5 19.6-119.1 71.8-210.7-22.6-72.8-80.9-103.4-154.7-103.4-154.7z"

    private static let shieldInnerFillD = "m115.3 360.6c-105.4-220.5-62-297.3 168.4-303.2 230.4-6 279.7 98.4 134.8 362.3-19.7 31.5-38.3 55.2-72.7 84.7-21.8 15.8-77 54.2-148.7-20.7-58.1-63.1-81.8-123.1-81.8-123.1z"

    private static let shieldStrokeD = "m81.8 374.5c-120.1-255.2-55.1-345.8 200.9-352.7 254.9-6.7 338.8 101.5 167.3 419.6-22.6 37.3-50.1 67.9-90.6 102.3-24.5 17.8-97.3 63.1-181.1-23.5-68-74-95.5-145.7-96.5-145.7z"

    private lazy var freewayWhitePath: CGPath = Self.parseSVGPath(Self.freewayWhiteD)
    private lazy var freewayGreenRingPath: CGPath = Self.parseSVGPath(Self.freewayGreenRingD)
    private lazy var shieldOuterWhitePath: CGPath = Self.parseSVGPath(Self.shieldOuterWhiteD)
    private lazy var shieldInnerFillPath: CGPath = Self.parseSVGPath(Self.shieldInnerFillD)
    private lazy var shieldStrokePath: CGPath = Self.parseSVGPath(Self.shieldStrokeD)

    func render(kind: RouteShieldKind, number: String, branch: String, canvasSize: CGFloat = 512) -> UIImage {
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = false
        let renderer = UIGraphicsImageRenderer(size: CGSize(width: canvasSize, height: canvasSize), format: format)

        let digits = number.isEmpty ? kind.defaultNumber : number
        return renderer.image { ctx in
            let cg = ctx.cgContext
            cg.setShouldAntialias(true)
            cg.setAllowsAntialiasing(true)

            switch kind {
            case .freeway:
                drawFreeway(in: cg, canvas: canvasSize, digits: digits, branch: branch)
            case .provincial:
                drawShield(in: cg, canvas: canvasSize, innerColor: UIColor(red: 0, green: 63.0/255.0, blue: 127.0/255.0, alpha: 1), digits: digits, branch: branch)
            case .expressway:
                drawShield(in: cg, canvas: canvasSize, innerColor: UIColor(red: 153.0/255.0, green: 0, blue: 0, alpha: 1), digits: digits, branch: branch)
            case .county:
                drawCounty(in: cg, canvas: canvasSize, digits: digits, branch: branch)
            }
        }
    }

    private func drawFreeway(in cg: CGContext, canvas: CGFloat, digits: String, branch: String) {
        let vbW: CGFloat = 595
        let vbH: CGFloat = 580
        let pad: CGFloat = canvas * 0.03
        let scale = min((canvas - pad * 2) / vbW, (canvas - pad * 2) / vbH)
        let ox = (canvas - vbW * scale) / 2
        let oy = (canvas - vbH * scale) / 2

        cg.saveGState()
        cg.translateBy(x: ox, y: oy)
        cg.scaleBy(x: scale, y: scale)

        cg.setFillColor(UIColor.white.cgColor)
        cg.addPath(freewayWhitePath)
        cg.fillPath()

        cg.setFillColor(UIColor(red: 0, green: 127.0/255.0, blue: 0, alpha: 1).cgColor)
        cg.addPath(freewayGreenRingPath)
        cg.fillPath(using: .evenOdd)

        drawText(digits: digits, branch: branch, color: .black, centerX: 297.5, centerY: 300,
                 singleSize: 220, doubleSize: 185, tripleSize: 150, branchSize: 108, stackBranch: true)
        cg.restoreGState()
    }

    private func drawShield(in cg: CGContext, canvas: CGFloat, innerColor: UIColor, digits: String, branch: String) {
        let vbW: CGFloat = 570
        let vbH: CGFloat = 600
        let pad: CGFloat = canvas * 0.03
        let scale = min((canvas - pad * 2) / vbW, (canvas - pad * 2) / vbH)
        let ox = (canvas - vbW * scale) / 2
        let oy = (canvas - vbH * scale) / 2
        let borderBlue = UIColor(red: 0, green: 63.0/255.0, blue: 127.0/255.0, alpha: 1)

        cg.saveGState()
        cg.translateBy(x: ox, y: oy)
        cg.scaleBy(x: scale, y: scale)

        cg.setFillColor(UIColor.white.cgColor)
        cg.addPath(shieldOuterWhitePath)
        cg.fillPath()

        cg.setFillColor(innerColor.cgColor)
        cg.addPath(shieldInnerFillPath)
        cg.fillPath()

        cg.setStrokeColor(borderBlue.cgColor)
        cg.setLineWidth(20)
        cg.setMiterLimit(10)
        cg.addPath(shieldStrokePath)
        cg.strokePath()

        drawText(digits: digits, branch: branch, color: .white, centerX: 285, centerY: 270,
                 singleSize: 290, doubleSize: 255, tripleSize: 185, branchSize: 118, stackBranch: true)
        cg.restoreGState()
    }

    private func drawCounty(in cg: CGContext, canvas: CGFloat, digits: String, branch: String) {
        let vb: CGFloat = 400
        let pad: CGFloat = canvas * 0.04
        let scale = (canvas - pad * 2) / vb
        let ox = (canvas - vb * scale) / 2
        let oy = (canvas - vb * scale) / 2

        cg.saveGState()
        cg.translateBy(x: ox, y: oy)
        cg.scaleBy(x: scale, y: scale)

        let bgRect = CGRect(x: 4, y: 4, width: 392, height: 392)
        let bgPath = UIBezierPath(roundedRect: bgRect, cornerRadius: 24)
        UIColor.white.setFill()
        bgPath.fill()

        let borderRect = CGRect(x: 18, y: 18, width: 364, height: 364)
        let borderPath = UIBezierPath(roundedRect: borderRect, cornerRadius: 16)
        borderPath.lineWidth = 14
        UIColor.black.setStroke()
        borderPath.stroke()

        drawText(digits: digits, branch: branch, color: .black, centerX: 200, centerY: 200,
                 singleSize: 210, doubleSize: 185, tripleSize: 155, branchSize: 96, stackBranch: true)
        cg.restoreGState()
    }

    private func drawText(digits: String, branch: String, color: UIColor, centerX: CGFloat, centerY: CGFloat,
                          singleSize: CGFloat, doubleSize: CGFloat, tripleSize: CGFloat,
                          branchSize: CGFloat, stackBranch: Bool) {
        let hasBranch = !branch.isEmpty
        let baseFontSize: CGFloat
        switch digits.count {
        case 1: baseFontSize = hasBranch ? singleSize * 0.80 : singleSize
        case 2: baseFontSize = hasBranch ? doubleSize * 0.82 : doubleSize
        default: baseFontSize = hasBranch ? tripleSize * 0.84 : tripleSize
        }

        let numAttrs: [NSAttributedString.Key: Any] = [
            .font: highwayFont(size: baseFontSize),
            .foregroundColor: color
        ]
        let numStr = NSAttributedString(string: digits, attributes: numAttrs)
        let numRect = numStr.boundingRect(with: CGSize(width: 1000, height: 1000), options: [.usesLineFragmentOrigin], context: nil)

        if hasBranch && stackBranch {
            let brAttrs: [NSAttributedString.Key: Any] = [
                .font: branchFont(size: branchSize),
                .foregroundColor: color
            ]
            let brStr = NSAttributedString(string: branch, attributes: brAttrs)
            let brSize = brStr.size()
            let gap: CGFloat = -baseFontSize * 0.10
            let totalH = numRect.height * 0.82 + gap + brSize.height
            let numY = centerY - totalH / 2 - numRect.height * 0.08
            let numX = centerX - numRect.width / 2
            numStr.draw(at: CGPoint(x: numX, y: numY))

            let brX = centerX - brSize.width / 2
            let brY = numY + numRect.height * 0.82 + gap
            brStr.draw(at: CGPoint(x: brX, y: brY))
        } else {
            let numX = centerX - numRect.width / 2
            let numY = centerY - numRect.height / 2
            numStr.draw(at: CGPoint(x: numX, y: numY))
        }
    }

    // Minimal SVG path parser supporting M/m, C/c, L/l, Z/z for official shield outlines
    private static func parseSVGPath(_ d: String) -> CGPath {
        let path = CGMutablePath()
        let chars = Array(d)
        var i = 0
        var cur = CGPoint.zero
        var start = CGPoint.zero
        var cmd: Character = "m"

        func skipSep() {
            while i < chars.count && (chars[i] == " " || chars[i] == "," || chars[i] == "\n" || chars[i] == "\t") {
                i += 1
            }
        }

        func readNumber() -> CGFloat? {
            skipSep()
            guard i < chars.count else { return nil }
            let startIdx = i
            if chars[i] == "-" || chars[i] == "+" { i += 1 }
            var hasDot = false
            while i < chars.count {
                let c = chars[i]
                if c >= "0" && c <= "9" { i += 1 }
                else if c == "." && !hasDot { hasDot = true; i += 1 }
                else { break }
            }
            guard i > startIdx else { return nil }
            return CGFloat(Double(String(chars[startIdx..<i])) ?? 0)
        }

        while i < chars.count {
            skipSep()
            guard i < chars.count else { break }
            let ch = chars[i]
            if ch.isLetter {
                cmd = ch
                i += 1
                if cmd == "z" || cmd == "Z" {
                    path.closeSubpath()
                    cur = start
                    continue
                }
            }
            switch cmd {
            case "m", "M":
                guard let x = readNumber(), let y = readNumber() else { break }
                let pt = cmd == "m" ? CGPoint(x: cur.x + x, y: cur.y + y) : CGPoint(x: x, y: y)
                path.move(to: pt)
                cur = pt
                start = pt
                cmd = (cmd == "m") ? "l" : "L"
            case "l", "L":
                guard let x = readNumber(), let y = readNumber() else { break }
                let pt = cmd == "l" ? CGPoint(x: cur.x + x, y: cur.y + y) : CGPoint(x: x, y: y)
                path.addLine(to: pt)
                cur = pt
            case "c", "C":
                guard let x1 = readNumber(), let y1 = readNumber(),
                      let x2 = readNumber(), let y2 = readNumber(),
                      let x3 = readNumber(), let y3 = readNumber() else { break }
                let c1 = cmd == "c" ? CGPoint(x: cur.x + x1, y: cur.y + y1) : CGPoint(x: x1, y: y1)
                let c2 = cmd == "c" ? CGPoint(x: cur.x + x2, y: cur.y + y2) : CGPoint(x: x2, y: y2)
                let end = cmd == "c" ? CGPoint(x: cur.x + x3, y: cur.y + y3) : CGPoint(x: x3, y: y3)
                path.addCurve(to: end, control1: c1, control2: c2)
                cur = end
            default:
                i += 1
            }
        }
        return path
    }
}
