"""Check Akwa TEST detail with Android UI Automator, without connecting to devices.

Use a synthetic emulator at 420 dpi, 2364 x 3990 px. Scroll until Property
type and Furnishing are visible with space above them for the price and
both actions. Save a UI Automator XML dump of this viewport.
Run python3 scripts/check-android-detail.py en wide.xml (or fr). Repeat at
2520 px. At 2360 px add --stacked and include both actions in the capture.
"""

import argparse
import re
import xml.etree.ElementTree as ET


def check(root, french, stacked):
    nodes = root.findall(".//node[@package='com.pachi.app']")

    def bounds(node):
        return tuple(map(int, re.findall(r"-?\d+", node.attrib["bounds"])))

    if not nodes:
        raise AssertionError("Expected a Pachi Android capture")
    left, top, right, bottom = bounds(nodes[0])

    def visible(attribute, value):
        matches = []
        for node in nodes:
            if node.get(attribute) == value:
                x, y, end, lower = bounds(node)
                if left <= x < end <= right and top <= y < lower <= bottom:
                    matches.append(node)
        if len(matches) != 1:
            raise AssertionError(f"Expected one visible {value}, found {len(matches)}")
        return matches[0]

    def text(value):
        return bounds(visible("text", value))

    label = text("Type de bien" if french else "Property type")
    amount = visible("resource-id", "listing-price-amount")
    expected = "200 000 XAF" if french else "200,000 XAF"
    if " ".join(amount.get("text", "").split()) != expected:
        raise AssertionError("Wrong Akwa price")
    text("par mois" if french else "per month")
    for action, name in (
        ("listing-request-viewing", "Demander une visite" if french else "Request a viewing"),
        ("listing-message-provider", "Contacter le prestataire" if french else "Message provider"),
    ):
        button = visible("resource-id", action)
        if button.get("content-desc") != name:
            raise AssertionError(f"Wrong accessible name for {action}")
        if any(button.get(key) != "true" for key in ("clickable", "enabled", "focusable")):
            raise AssertionError(f"Inactive {action}")

    kind = text("Appartement" if french else "Apartment")
    furnishing = text("Partiellement meublé" if french else "Partly furnished")
    furnishing_label = text("Ameublement" if french else "Furnishing")
    if kind[0] < label[2] or furnishing[0] < furnishing_label[2]:
        raise AssertionError("Fact values overlap their labels")
    card = bounds(visible("resource-id", "listing-price-card"))
    if stacked:
        if card[3] > label[1]:
            raise AssertionError("Expected price above facts")
    elif card[0] < max(kind[2], furnishing[2]):
        raise AssertionError("Expected price beside facts")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("locale", choices=["en", "fr"])
    parser.add_argument("capture")
    parser.add_argument("--stacked", action="store_true")
    args = parser.parse_args()
    check(ET.parse(args.capture).getroot(), args.locale == "fr", args.stacked)
