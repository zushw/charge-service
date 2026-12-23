# One public subnet. The machine has a public address only to get out (images, the session tunnel);
# nothing gets in.

resource "aws_vpc" "this" {
  cidr_block           = "10.0.0.0/16"
  enable_dns_support   = true
  enable_dns_hostnames = true
  tags                 = { Name = var.name }
}

# Not every zone of a region offers every machine type: left to AWS, the subnet may land in one that
# does not, and the machine is refused after the rest was created.
data "aws_ec2_instance_type_offerings" "machine" {
  location_type = "availability-zone"

  filter {
    name   = "instance-type"
    values = [var.instance_type]
  }
}

resource "aws_subnet" "public" {
  vpc_id                  = aws_vpc.this.id
  cidr_block              = "10.0.1.0/24"
  map_public_ip_on_launch = true
  availability_zone       = sort(data.aws_ec2_instance_type_offerings.machine.locations)[0]
  tags                    = { Name = "${var.name}-public" }

  # Moving the subnet replaces the machine and erases its data.
  lifecycle {
    ignore_changes = [availability_zone]
  }
}

resource "aws_internet_gateway" "this" {
  vpc_id = aws_vpc.this.id
  tags   = { Name = var.name }
}

resource "aws_route_table" "public" {
  vpc_id = aws_vpc.this.id

  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.this.id
  }

  tags = { Name = "${var.name}-public" }
}

resource "aws_route_table_association" "public" {
  subnet_id      = aws_subnet.public.id
  route_table_id = aws_route_table.public.id
}

resource "aws_security_group" "machine" {
  name        = "${var.name}-machine"
  description = "No inbound rule; anything out."
  vpc_id      = aws_vpc.this.id

  # Written empty on purpose: an inbound rule added by hand is removed at the next apply.
  ingress = []

  egress {
    description = "images, AWS services, package repositories"
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}
