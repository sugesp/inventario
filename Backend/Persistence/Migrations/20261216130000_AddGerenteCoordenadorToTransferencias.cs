using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Persistence.Context;

namespace Persistence.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261216130000_AddGerenteCoordenadorToTransferencias")]
public class AddGerenteCoordenadorToTransferencias : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name: "GerenteCoordenador",
            table: "Transferencias",
            type: "varchar(200)",
            maxLength: 200,
            nullable: true);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(name: "GerenteCoordenador", table: "Transferencias");
    }
}
