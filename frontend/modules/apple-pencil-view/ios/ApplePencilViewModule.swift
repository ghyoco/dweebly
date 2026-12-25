import ExpoModulesCore

public final class ApplePencilViewModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ApplePencilView")

    View(ApplePencilTouchView.self) {
      Prop("pencilOnly", true) { (view: ApplePencilTouchView, pencilOnly: Bool) in
        view.pencilOnly = pencilOnly
      }

      Events(
        "onStrokeStart",
        "onStrokeMove",
        "onStrokeEnd",
        "onStrokeCancel"
      )
    }
  }
}
