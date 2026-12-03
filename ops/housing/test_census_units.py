import io
import unittest
from unittest.mock import patch
import openpyxl
from census_units import fetch, BASE, STATES

class CensusTables(unittest.TestCase):
    def source(self, year=2025, count=20, include_all=True):
        workbook=openpyxl.Workbook()
        sheet=workbook.active
        sheet.append(["Header"])
        sheet.append(["Annual Estimates of Housing Units for Counties in Kansas: April 1, 2020 to July 1, 2025"])
        sheet.append(["Geographic Area"])
        sheet.append([None,None,2020,2021,2022,2023,2024,year])
        counties=STATES["20"][1]
        for county in (counties if include_all else counties[:-1]):
            sheet.append(["."+county+" County, Kansas",0,0,0,0,0,10,count])
        output=io.BytesIO()
        workbook.save(output)
        output.seek(0)
        output.geturl=lambda: BASE+"CO-EST2025-HU-20.xlsx"
        return output
    def test_rights_boundary_and_annual_layout(self):
        with patch("urllib.request.urlopen") as request:
            with self.assertRaises(KeyError):
                fetch("99")
            request.assert_not_called()
        for data in (self.source(year=2023),self.source(count=-2),self.source(count="unknown"),self.source(include_all=False)):
            with patch("urllib.request.urlopen",return_value=data), self.assertRaises(ValueError):
                fetch("20")
        data=self.source()
        data.geturl=lambda:"https://example.com/foreign.xlsx"
        with patch("urllib.request.urlopen",return_value=data), self.assertRaises(ValueError):
            fetch("20")
    def test_counts_have_verified_geography_and_source(self):
        with patch("urllib.request.urlopen",return_value=self.source()) as request:
            rows=fetch("20")
        self.assertEqual(len(rows),4)
        self.assertEqual(rows[0]["previous"],10)
        self.assertEqual(rows[0]["current"],20)
        self.assertEqual(rows[0]["source"],BASE+"CO-EST2025-HU-20.xlsx")
        self.assertEqual(request.call_args.args,(rows[0]["source"],))
