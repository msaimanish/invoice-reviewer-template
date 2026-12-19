import Foundation
import CoreGraphics
import Vision

struct Page: Encodable {
    let page: Int
    let rows: [String]
}

struct OCRFailure: Error {}

func recognize(_ path: String) throws -> [Page] {
    guard let document = CGPDFDocument(URL(fileURLWithPath: path) as CFURL) else { throw OCRFailure() }
    return try (1...document.numberOfPages).map { index in
        guard let page = document.page(at: index) else { throw OCRFailure() }
        let box = page.getBoxRect(.mediaBox)
        let width = Int(box.width * 3)
        let height = Int(box.height * 3)
        guard let canvas = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
            space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { throw OCRFailure() }
        canvas.setFillColor(CGColor(gray: 1, alpha: 1))
        canvas.fill(CGRect(x: 0, y: 0, width: width, height: height))
        canvas.scaleBy(x: 3, y: 3)
        canvas.translateBy(x: -box.minX, y: -box.minY)
        canvas.drawPDFPage(page)
        guard let image = canvas.makeImage() else { throw OCRFailure() }

        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = false
        try VNImageRequestHandler(cgImage: image).perform([request])
        let words = (request.results ?? []).compactMap { observation -> (CGFloat, CGFloat, String)? in
            guard let value = observation.topCandidates(1).first?.string else { return nil }
            return (observation.boundingBox.midY, observation.boundingBox.minX, value)
        }.sorted { $0.0 > $1.0 }
        var rows: [(CGFloat, [(CGFloat, String)])] = []
        for (y, x, value) in words {
            if let row = rows.indices.last, abs(rows[row].0 - y) < 0.008 {
                rows[row].1.append((x, value))
            } else {
                rows.append((y, [(x, value)]))
            }
        }
        return Page(page: index, rows: rows.map { $0.1.sorted { $0.0 < $1.0 }.map { $0.1 }.joined(separator: " ") })
    }
}

let output = try recognize(CommandLine.arguments[1])
FileHandle.standardOutput.write(try JSONEncoder().encode(output))
