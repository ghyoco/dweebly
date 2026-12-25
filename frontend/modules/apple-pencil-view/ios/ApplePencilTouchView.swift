import ExpoModulesCore
import UIKit

final class ApplePencilTouchView: ExpoView {
  let onStrokeStart = EventDispatcher()
  let onStrokeMove = EventDispatcher()
  let onStrokeEnd = EventDispatcher()
  let onStrokeCancel = EventDispatcher()

  var pencilOnly: Bool = true {
    didSet {
      if pencilOnly, let active = activeTouch, active.type != .pencil {
        cancelActiveStroke()
      }
    }
  }

  private var activeTouch: UITouch?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isMultipleTouchEnabled = false
    isOpaque = false
    backgroundColor = .clear
    isUserInteractionEnabled = true
  }

  override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
    guard activeTouch == nil, let touch = touches.first(where: isTouchAccepted) else {
      return
    }
    activeTouch = touch
    onStrokeStart(makePointPayload(from: touch))
  }

  override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent?) {
    guard let active = activeTouch, touches.contains(active) else {
      return
    }
    guard isTouchAccepted(active) else {
      cancelActiveStroke()
      return
    }
    let samples = coalescedSamples(for: active, event: event)
    onStrokeMove(["points": samples.map { makePointPayload(from: $0) }])
  }

  override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) {
    guard let active = activeTouch, touches.contains(active) else {
      return
    }
    activeTouch = nil
    guard isTouchAccepted(active) else {
      onStrokeCancel()
      return
    }
    onStrokeEnd(makePointPayload(from: active))
  }

  override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent?) {
    guard let active = activeTouch, touches.contains(active) else {
      return
    }
    cancelActiveStroke()
  }

  private func cancelActiveStroke() {
    activeTouch = nil
    onStrokeCancel()
  }

  private func isTouchAccepted(_ touch: UITouch) -> Bool {
    if pencilOnly {
      return touch.type == .pencil
    }
    return touch.type == .pencil || touch.type == .direct
  }

  private func coalescedSamples(for touch: UITouch, event: UIEvent?) -> [UITouch] {
    guard let coalesced = event?.coalescedTouches(for: touch), !coalesced.isEmpty else {
      return [touch]
    }
    return coalesced
  }

  private func normalizedPressure(for touch: UITouch) -> Double {
    guard touch.maximumPossibleForce > 0 else {
      return 0.5
    }
    return min(1.0, max(0.0, Double(touch.force / touch.maximumPossibleForce)))
  }

  private func makePointPayload(from touch: UITouch) -> [String: Any] {
    let location = touch.preciseLocation(in: self)
    return [
      "x": Double(location.x),
      "y": Double(location.y),
      "pressure": normalizedPressure(for: touch),
      // Convert UIKit TimeInterval (seconds) to ms to match JS/PointerEvent timestamps.
      "timestamp": touch.timestamp * 1000.0,
      "touchType": touch.type == .pencil ? "pencil" : "finger"
    ]
  }
}
