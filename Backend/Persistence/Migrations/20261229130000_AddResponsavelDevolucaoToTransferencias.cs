using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Persistence.Context;

namespace Persistence.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261229130000_AddResponsavelDevolucaoToTransferencias")]
public class AddResponsavelDevolucaoToTransferencias : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name: "ResponsavelDevolucao",
            table: "Transferencias",
            type: "varchar(200)",
            maxLength: 200,
            nullable: true);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(name: "ResponsavelDevolucao", table: "Transferencias");
    }
}
